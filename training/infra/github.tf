# Lets GitHub Actions deploy without a password or key file. For each workflow run, GitHub signs
# a short note saying which repository and branch it is. Google checks the signature and hands
# back access that expires within the hour, so there is no secret to leak.

resource "google_iam_workload_identity_pool" "github" {
  workload_identity_pool_id = "github"
  depends_on                = [google_project_service.needed]
}

resource "google_iam_workload_identity_pool_provider" "github" {
  workload_identity_pool_id          = google_iam_workload_identity_pool.github.workload_identity_pool_id
  workload_identity_pool_provider_id = "actions"
  attribute_mapping = {
    "google.subject"          = "assertion.sub"
    "attribute.repository_id" = "assertion.repository_id"
  }
  # Only this repository, and only its main branch. The number cannot be reused, unlike a name.
  attribute_condition = "assertion.repository_id == '${var.github_repository_id}' && assertion.ref == 'refs/heads/main'"

  oidc {
    issuer_uri = "https://token.actions.githubusercontent.com"
  }
}

# What GitHub Actions may do: upload images and update this one job.
resource "google_service_account" "deployer" {
  account_id   = "street-deployer"
  display_name = "GitHub Actions deploys as this account"
  depends_on   = [google_project_service.needed]
}

resource "google_service_account_iam_member" "github_is_deployer" {
  service_account_id = google_service_account.deployer.name
  role               = "roles/iam.workloadIdentityUser"
  member             = "principalSet://iam.googleapis.com/${google_iam_workload_identity_pool.github.name}/attribute.repository_id/${var.github_repository_id}"
}

resource "google_artifact_registry_repository_iam_member" "deployer_uploads" {
  repository = google_artifact_registry_repository.images.name
  location   = google_artifact_registry_repository.images.location
  role       = "roles/artifactregistry.writer"
  member     = google_service_account.deployer.member
}

resource "google_cloud_run_v2_job_iam_member" "deployer_updates" {
  name     = google_cloud_run_v2_job.trainer.name
  location = google_cloud_run_v2_job.trainer.location
  role     = "roles/run.developer"
  member   = google_service_account.deployer.member
}

# Updating a job that runs as the trainer needs permission to act as the trainer.
resource "google_service_account_iam_member" "deployer_acts_as_trainer" {
  service_account_id = google_service_account.trainer.name
  role               = "roles/iam.serviceAccountUser"
  member             = google_service_account.deployer.member
}
