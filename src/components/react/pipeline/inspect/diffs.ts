import type { Message } from "@/data/pipeline";

export type ChangeType = "feat" | "fix" | "perf" | "test" | "chore" | "infra";

/** Type, changed file, why the change was made, and the diff itself. */
type Change = [ChangeType, string, string, string];

// $A, $B and $C are filled in per commit so repeated changes still differ.
export const changes: Record<Message, Change> = {
  // Go
  "generate handler tests": [
    "test",
    "internal/http/login_test.go",
    "Cover the login handler's rejection paths before refactoring it.",
    ` func TestLogin(t *testing.T) {
 	h := NewHandler(fakeStore{})
+	for _, tc := range []struct{ body string; want int }{
+		{"", http.StatusBadRequest},
+		{"{}", http.StatusUnauthorized},
+		{lockedUser, http.StatusLocked},
+	} {
+		assertStatus(t, h.Login, tc.body, tc.want)
+	}
-	assertStatus(t, h.Login, "", 400)
 }`,
  ],
  "fix token refresh": [
    "fix",
    "internal/session/refresh.go",
    "Concurrent refreshes reused a rotated token and logged users out.",
    ` func (s *Store) Refresh(ctx context.Context, id string) (*Token, error) {
-	tok, err := s.issuer.Refresh(ctx, id)
-	return tok, err
+	v, err, _ := s.group.Do(id, func() (any, error) {
+		ctx, cancel := context.WithTimeout(ctx, $A*time.Second)
+		defer cancel()
+		return s.issuer.Refresh(ctx, id)
+	})
+	if err != nil {
+		return nil, fmt.Errorf("refresh %s: %w", id, err)
+	}
+	return v.(*Token), nil
 }`,
  ],
  "retry failed payouts": [
    "feat",
    "payout/worker.go",
    "Transient bank errors were sending payouts straight to the dead-letter queue.",
    ` func (w *Worker) Send(ctx context.Context, p Payout) error {
-	return w.bank.Transfer(ctx, p)
+	return retry.Do(ctx, retry.Policy{
+		Attempts: $A,
+		Backoff:  $C * time.Millisecond,
+		RetryOn:  bank.IsTransient,
+	}, func() error {
+		return w.bank.Transfer(ctx, p.WithKey(p.ID))
+	})
 }`,
  ],
  "add refund approval": [
    "feat",
    "refund/approve.go",
    "Large refunds now wait for a second person to approve them.",
    ` func (s *Service) Create(ctx context.Context, r Refund) error {
 	if err := r.Validate(); err != nil {
 		return err
 	}
-	r.Status = Approved
+	r.Status = Approved
+	if r.Amount > $C*100 {
+		r.Status = PendingApproval
+		s.queue.Publish(ctx, "refund.review", r.ID)
+	}
 	return s.db.Insert(ctx, r)
 }`,
  ],
  "add approval signal": [
    "feat",
    "release/gate.go",
    "Production releases pause until an on-call engineer approves.",
    ` func (g *Gate) Promote(ctx context.Context, rel Release) error {
 	if rel.Env == "prod" {
-		g.log.Info("promoting", "sha", rel.SHA)
+		sig, err := g.signals.Wait(ctx, rel.ID, $B*time.Minute)
+		if err != nil {
+			return fmt.Errorf("awaiting approval: %w", err)
+		}
+		rel.ApprovedBy = sig.User
 	}
 	return g.deployer.Apply(ctx, rel)
 }`,
  ],
  "add rollback step": [
    "feat",
    "provision/steps.go",
    "Undo completed provisioning steps when a later one fails.",
    ` func Run(ctx context.Context, steps []Step) error {
 	for i, step := range steps {
 		if err := step.Apply(ctx); err != nil {
+			for j := i - 1; j >= 0; j-- {
+				err = errors.Join(err, steps[j].Undo(ctx))
+			}
 			return err
 		}
 	}
 	return nil
 }`,
  ],

  // TypeScript
  "shorten sign-up form": [
    "feat",
    "src/signup/Form.tsx",
    "Fewer required fields should lift sign-up completion.",
    ` export const fields: Field[] = [
   { name: "email", required: true },
   { name: "password", required: true },
-  { name: "company", required: true },
-  { name: "phone", required: true },
-  { name: "teamSize", required: false },
+  { name: "company", required: false, later: true },
 ];
 
-export const steps = 4;
+export const steps = 2;`,
  ],
  "add feature flag": [
    "feat",
    "src/flags/registry.ts",
    "Roll out the new pricing page to a small share of visitors first.",
    ` export const flags = defineFlags({
   darkCheckout: { rollout: 100 },
+  newPricing: {
+    rollout: $A,
+    audience: "visitors",
+    owner: "growth",
+  },
 });`,
  ],
  "add welcome email step": [
    "feat",
    "src/onboarding/flow.ts",
    "Send a welcome email as soon as the workspace exists.",
    ` export async function onboard(user: User) {
   const ws = await createWorkspace(user);
+  await mailer.send({
+    to: user.email,
+    template: "welcome-v$A",
+    data: { workspace: ws.name },
+  });
   await track("onboarded", { id: user.id });
   return ws;
 }`,
  ],
  "scaffold reward workflow": [
    "feat",
    "src/referrals/rewards.ts",
    "Lay out the states a referral reward moves through.",
    `+export type RewardState = "pending" | "eligible" | "paid";
+
+export function next(state: RewardState, days: number): RewardState {
+  if (state === "pending" && days >= $B) return "eligible";
+  return state;
+}
+
+export const REWARD_CENTS = $C * 10;`,
  ],

  // Rust
  "speed up key rotation": [
    "perf",
    "src/keys/rotate.rs",
    "Rotate tenant keys in parallel instead of one at a time.",
    ` pub async fn rotate_all(vault: &Vault, keys: Vec<KeyId>) -> Result<()> {
-    for key in keys {
-        vault.rotate(key).await?;
-    }
-    Ok(())
+    stream::iter(keys)
+        .map(|key| vault.rotate(key))
+        .buffer_unordered($B)
+        .try_collect::<Vec<_>>()
+        .await?;
+    Ok(())
 }`,
  ],
  "add retry budget": [
    "feat",
    "src/proxy/retry.rs",
    "Cap retries so an outage downstream cannot amplify traffic.",
    ` impl Policy {
     pub fn should_retry(&self, attempt: u32) -> bool {
-        attempt < 3
+        attempt < $A && self.budget.try_spend()
     }
 }
+
+pub struct Budget {
+    ratio: f32,
+    spent: AtomicU32,
+}`,
  ],
  "batch event writes": [
    "perf",
    "src/sink/writer.rs",
    "Group events into one insert to cut database round trips.",
    ` while let Some(event) = rx.recv().await {
-    sink.insert(event).await?;
+    let mut batch = vec![event];
+    rx.recv_many(&mut batch, $C).await;
+    sink.insert_many(&batch).await?;
+    metrics::histogram!("ingest.batch").record(batch.len() as f64);
 }`,
  ],
  "tune alert thresholds": [
    "chore",
    "src/detect/config.rs",
    "The old thresholds paged on normal weekend traffic.",
    ` impl Default for Detector {
     fn default() -> Self {
         Self {
-            z_score: 2.5,
-            window_secs: 60,
-            min_samples: 10,
+            z_score: 3.$A,
+            window_secs: $C,
+            min_samples: $B,
         }
     }
 }`,
  ],

  // Java
  "round invoice totals": [
    "fix",
    "src/main/java/ledger/InvoiceTotals.java",
    "Floating point sums drifted by a cent on long invoices.",
    ` public final class InvoiceTotals {
-    public double total(List<Line> lines) {
-        return lines.stream().mapToDouble(Line::amount).sum();
+    public BigDecimal total(List<Line> lines) {
+        return lines.stream()
+            .map(Line::amount)
+            .reduce(BigDecimal.ZERO, BigDecimal::add)
+            .setScale(2, RoundingMode.HALF_EVEN);
     }
 }`,
  ],
  "cache tenant lookups": [
    "perf",
    "src/main/java/billing/TenantClient.java",
    "Every billing call fetched the same tenant record again.",
    ` public class TenantClient {
+    private final Cache<String, Tenant> cache = Caffeine.newBuilder()
+        .maximumSize($C * 10)
+        .expireAfterWrite(Duration.ofMinutes($A))
+        .build();
 
     public Tenant find(String id) {
-        return http.get("/tenants/" + id, Tenant.class);
+        return cache.get(id, k -> http.get("/tenants/" + k, Tenant.class));
     }
 }`,
  ],

  // C#
  "add invoice export": [
    "feat",
    "Invoicing/ExportController.cs",
    "Finance teams asked for a CSV export of monthly invoices.",
    ` [ApiController, Route("invoices")]
 public class ExportController(IInvoiceStore store) : ControllerBase
 {
+    [HttpGet("export")]
+    public async Task<IActionResult> Export(int month)
+    {
+        var rows = await store.ForMonthAsync(month, limit: $C * 10);
+        return File(Csv.Write(rows), "text/csv", $"invoices-{month}.csv");
+    }
 }`,
  ],
  "batch nightly settlements": [
    "perf",
    "Settlement/NightlyJob.cs",
    "Settle merchants in batches so the job finishes before morning.",
    ` public async Task RunAsync(CancellationToken ct)
 {
     var pending = await _repo.PendingAsync(ct);
-    foreach (var s in pending)
-        await _bank.SettleAsync(s, ct);
+    foreach (var batch in pending.Chunk($B))
+    {
+        await _bank.SettleBatchAsync(batch, ct);
+        _log.LogInformation("Settled {Count}", batch.Length);
+    }
 }`,
  ],
  "sync directory groups": [
    "feat",
    "Directory/GroupSync.cs",
    "Keep local groups aligned with the company directory.",
    ` public class GroupSync(IGraph graph, IGroupRepo repo) : BackgroundService
 {
     protected override async Task ExecuteAsync(CancellationToken ct)
     {
-        await Task.CompletedTask;
+        using var timer = new PeriodicTimer(TimeSpan.FromMinutes($B));
+        while (await timer.WaitForNextTickAsync(ct))
+            await repo.UpsertAsync(await graph.GroupsAsync(ct), ct);
     }
 }`,
  ],
  "record admin actions": [
    "feat",
    "Audit/AdminAuditFilter.cs",
    "Compliance needs a record of every administrative change.",
    ` public async Task OnActionExecutionAsync(
     ActionExecutingContext ctx, ActionExecutionDelegate next)
 {
-    await next();
+    var result = await next();
+    await _audit.WriteAsync(new AuditEntry(
+        Actor: ctx.HttpContext.User.Identity!.Name!,
+        Action: ctx.ActionDescriptor.DisplayName!,
+        Ok: result.Exception is null,
+        RetainDays: $C));
 }`,
  ],

  // Python
  "backfill usage metrics": [
    "fix",
    "jobs/backfill_usage.py",
    "A dropped partition left a gap in the usage report.",
    `+from datetime import date, timedelta
+from report import usage
+
+def backfill(start: date, days: int = $B) -> int:
+    rows = 0
+    for i in range(days):
+        rows += usage.rebuild(start + timedelta(days=i))
+    return rows`,
  ],
  "add forecast model": [
    "feat",
    "forecast/models.py",
    "Add a seasonal model alongside the moving average.",
    ` MODELS = {
     "baseline": MovingAverage(window=7),
+    "seasonal": SeasonalNaive(
+        period=7,
+        horizon=$B,
+        smoothing=0.$A,
+    ),
 }
 
-DEFAULT = "baseline"
+DEFAULT = "seasonal"`,
  ],

  // Terraform
  "add read replica": [
    "infra",
    "data/postgres.tf",
    "Move reporting queries off the primary database.",
    `+resource "cloud_postgres_instance" "orders_replica" {
+  name        = "pg-orders-replica-$A"
+  mode        = "replica"
+  source_id   = cloud_postgres_instance.orders.id
+  region      = "us-east"
+  tier        = "db-standard-4"
+}`,
  ],
  "extend backup retention": [
    "infra",
    "data/postgres.tf",
    "Keep user database backups long enough for the audit window.",
    ` resource "cloud_postgres_instance" "users" {
   name = "pg-users"
-  backup_retention_days        = 7
-  geo_redundant_backup_enabled = false
+  backup_retention_days        = 35
+  geo_redundant_backup_enabled = true
 }`,
  ],
  "scale up session cache": [
    "infra",
    "data/redis.tf",
    "The session cache is evicting active sessions at peak.",
    ` resource "cloud_redis_cluster" "sessions" {
   name     = "redis-sessions"
-  tier     = "standard"
-  capacity = 1
+  tier     = "high-memory"
+  capacity = 2
+  shards   = $A
 }`,
  ],
  "set cache eviction policy": [
    "infra",
    "data/redis.tf",
    "Evict the least recently used catalog entries when memory fills.",
    ` resource "cloud_redis_cluster" "catalog" {
   name = "redis-catalog"
   config {
-    maxmemory_policy = "noeviction"
+    maxmemory_policy = "allkeys-lru"
+    maxmemory_reserved = $C
   }
 }`,
  ],
  "add dead-letter queue": [
    "infra",
    "messaging/queues.tf",
    "Park payout messages that keep failing so they can be inspected.",
    ` resource "cloud_message_queue" "payouts" {
   name = "q-payouts"
-  max_delivery_count = 10
+  max_delivery_count     = $A
+  dead_letter_on_expiry  = true
+  visibility_timeout_sec = $B
 }`,
  ],
  "add queue partitions": [
    "infra",
    "messaging/events.tf",
    "More partitions let more consumers read events in parallel.",
    `-resource "cloud_event_stream" "events" {
-  name            = "q-events"
-  partition_count = 2
-}
+resource "cloud_event_stream" "events_v2" {
+  name              = "q-events-v2"
+  partition_count   = 16
+  retention_days    = $A
+}`,
  ],
  "add build runner VM": [
    "infra",
    "compute/runners.tf",
    "Give the build fleet another runner.",
    `+resource "cloud_compute_instance" "build_02" {
+  name       = "vm-build-02"
+  project_id = cloud_project.shared.id
+  region     = "us-east"
+  machine    = "c3-standard-8"
+  user       = "runner"
+  labels     = { pool = "build-$A" }
+}`,
  ],
  "resize bastion host": [
    "infra",
    "compute/bastion.tf",
    "The bastion ran out of memory during incident response.",
    ` resource "cloud_compute_instance" "bastion" {
   name = "vm-bastion"
-  machine = "e2-small"
+  machine = "e2-medium"
   boot_disk {
-    size_gb = 30
+    size_gb = $B
   }
 }`,
  ],
  "add API DNS record": [
    "infra",
    "dns/public.tf",
    "Point the public API hostname at the new gateway.",
    `+resource "cloud_dns_record" "api" {
+  name       = "api"
+  zone       = "example.com"
+  project_id = "proj-shared"
+  ttl        = $C
+  records    = ["203.0.113.$B"]
+}`,
  ],
  "lower DNS TTL": [
    "infra",
    "dns/internal.tf",
    "Shorter caching ahead of next week's migration.",
    ` resource "cloud_private_dns_record" "db" {
   name = "db"
   zone = "internal.zone"
-  ttl  = 3600
+  ttl  = $B
 }`,
  ],
  "create project group": [
    "infra",
    "core/groups.tf",
    "Collect shared services under one project scope.",
    `+resource "cloud_project" "shared" {
+  name   = "proj-shared"
+  region = "us-east"
+  labels = {
+    owner       = "platform"
+    cost_center = "cc-$C"
+  }
+}`,
  ],
  "add on-call group": [
    "infra",
    "identity/groups.tf",
    "Grant incident access through a dedicated on-call group.",
    `+resource "iam_directory_group" "oncall" {
+  name        = "grp-oncall"
+  security    = true
+  description = "Engineers on rotation $A"
+  owners      = [data.iam_user.lead.id]
+}`,
  ],
  "add managed identity": [
    "infra",
    "identity/gateway.tf",
    "Replace the gateway's stored secret with a workload identity.",
    `-resource "vault_kv_secret" "gateway" {
-  name  = "gateway-secret"
-  value = var.gateway_secret
-}
+resource "cloud_workload_identity" "gateway" {
+  name       = "id-gateway"
+  project_id = "proj-shared"
+  region     = "us-east"
+}`,
  ],
  "federate CI identity": [
    "infra",
    "identity/ci.tf",
    "Let CI sign in with short-lived OIDC tokens.",
    `+resource "cloud_oidc_federation" "ci" {
+  name        = "ci-main"
+  identity_id = cloud_workload_identity.ci_runner.id
+  issuer      = "https://oidc.ci.internal"
+  subject     = "repo:acme/infra:ref:refs/heads/main"
+  audience    = ["sts://workload-identity"]
+}`,
  ],
  "assign reader role": [
    "infra",
    "rbac/readers.tf",
    "Give the support group read-only access to shared resources.",
    `+resource "cloud_role_binding" "reader" {
+  scope        = cloud_project.shared.id
+  role         = "viewer"
+  principal_id = iam_directory_group.support.id
+}`,
  ],
  "scope deployer role": [
    "infra",
    "rbac/deployer.tf",
    "The deployer could change the whole account.",
    ` resource "cloud_role_binding" "deployer" {
-  scope        = data.cloud_account.current.id
-  role         = "admin"
+  scope        = cloud_project.apps.id
+  role         = "editor"
   principal_id = var.deployer_id
 }`,
  ],
  "widen subnet": [
    "infra",
    "network/vpc.tf",
    "The application subnet is nearly out of addresses.",
    ` resource "cloud_subnet" "app" {
   name       = "subnet-app"
   network_id = "net-core"
-  cidr_block = "10.0.$A.0/26"
+  cidr_block = "10.0.$A.0/24"
 }`,
  ],
  "add private endpoint": [
    "infra",
    "network/endpoints.tf",
    "Keep storage traffic off the public internet.",
    `+resource "cloud_private_endpoint" "storage" {
+  name      = "pe-storage"
+  subnet_id = cloud_subnet.data.id
+  service_target {
+    name   = "object-storage"
+    scopes = ["buckets"]
+  }
+}`,
  ],

  // Addons
  "rotate cluster issuer": [
    "chore",
    "addons/cert-manager/issuer.yaml",
    "Move issuance to a fresh ACME account key.",
    ` kind: ClusterIssuer
 spec:
   acme:
     server: https://acme-v02.api.letsencrypt.org/directory
     privateKeySecretRef:
-      name: issuer-account-key
+      name: issuer-account-key-$A`,
  ],
  "upgrade cert-manager chart": [
    "chore",
    "addons/cert-manager/app.yaml",
    "Pick up the latest patch release.",
    ` spec:
   source:
     chart: cert-manager
-    targetRevision: 1.15.$A
+    targetRevision: 1.16.$A`,
  ],
  "raise ingress replica count": [
    "infra",
    "addons/traefik/values.yaml",
    "Add headroom for peak traffic.",
    ` deployment:
-  replicas: 2
+  replicas: $A
+podDisruptionBudget:
+  enabled: true
+  maxUnavailable: 1`,
  ],
  "enable HTTP/3 on traefik": [
    "feat",
    "addons/traefik/values.yaml",
    "Faster connections for mobile clients.",
    ` ports:
   websecure:
     port: 8443
+    http3:
+      enabled: true
+      advertisedPort: 443`,
  ],
  "sync new zone with external-dns": [
    "infra",
    "addons/external-dns/values.yaml",
    "Publish records in the new regional zone.",
    ` provider: webhook
 domainFilters:
   - example.com
+  - eu$A.example.com
-interval: 5m
+interval: 1m`,
  ],
  "pin external-dns chart": [
    "chore",
    "addons/external-dns/app.yaml",
    "Stop unreviewed chart upgrades from rolling out.",
    `   source:
     chart: external-dns
-    targetRevision: "*"
+    targetRevision: 1.15.$A`,
  ],
  "extend metrics retention": [
    "chore",
    "addons/prometheus/values.yaml",
    "Keep enough history for monthly capacity reviews.",
    ` prometheusSpec:
-  retention: 15d
+  retention: $Bd
   storageSpec:
-    storage: 100Gi
+    storage: $CGi`,
  ],
  "add scrape config": [
    "feat",
    "addons/prometheus/monitors.yaml",
    "Collect metrics from the edge proxy.",
    `+kind: ServiceMonitor
+metadata:
+  name: edge-proxy
+spec:
+  endpoints:
+    - port: metrics
+      interval: $Bs`,
  ],
  "add latency dashboard": [
    "feat",
    "addons/grafana/values.yaml",
    "Show request latency per service on one board.",
    ` dashboards:
   default:
     cluster-health: { gnetId: 315 }
+    service-latency:
+      json: dashboards/latency-p99.json
+      datasource: prometheus`,
  ],
  "upgrade grafana chart": [
    "chore",
    "addons/grafana/app.yaml",
    "Bring in upstream security fixes.",
    `   source:
     chart: grafana
-    targetRevision: 8.7.$A
+    targetRevision: 8.8.$A`,
  ],
  "require resource limits": [
    "feat",
    "addons/kyverno/policies/limits.yaml",
    "One unbounded pod should not starve its node.",
    `+kind: ClusterPolicy
+metadata:
+  name: require-limits
+spec:
+  validationFailureAction: Enforce
+  rules:
+    - name: check-memory
+      validate:
+        pattern:
+          spec.containers: [{ resources.limits.memory: "?*" }]`,
  ],
  "block privileged pods": [
    "fix",
    "addons/kyverno/policies/privileged.yaml",
    "Enforce the policy that has been auditing for a month.",
    ` metadata:
   name: disallow-privileged
 spec:
-  validationFailureAction: Audit
+  validationFailureAction: Enforce
+  background: true`,
  ],
  "shorten secret refresh": [
    "chore",
    "addons/external-secrets/store.yaml",
    "Rotated secrets should reach pods sooner.",
    ` kind: ExternalSecret
 spec:
-  refreshInterval: 1h
+  refreshInterval: $Am
   secretStoreRef:
     name: vault`,
  ],
  "add cluster secret store": [
    "infra",
    "addons/external-secrets/cluster-store.yaml",
    "Share one vault connection across namespaces.",
    `+kind: ClusterSecretStore
+metadata:
+  name: vault-shared
+spec:
+  provider:
+    vault:
+      server: https://vault-shared-$A.internal:8200
+      auth:
+        kubernetes:
+          role: external-secrets`,
  ],
};
