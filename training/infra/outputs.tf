output "bucket" {
  value = google_storage_bucket.training.url
}

# Paste these four into GitHub, under Settings > Secrets and variables > Actions > Variables.
output "github_variables" {
  value = {
    GCP_PROJECT  = var.project
    GCP_REGION   = var.region
    GCP_PROVIDER = google_iam_workload_identity_pool_provider.github.name
    GCP_DEPLOYER = google_service_account.deployer.email
  }
}
