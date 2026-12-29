# Everything the training needs on Google Cloud. `terraform plan` shows what would change,
# `terraform apply` does it, and `terraform destroy` removes it all again.
# None of this costs money while idle, apart from the few gigabytes it stores.

terraform {
  required_version = ">= 1.9"
  required_providers {
    google = {
      source  = "hashicorp/google"
      version = "~> 8.12"
    }
  }
  # Terraform remembers what it made in this bucket. You name it once, in `terraform init`.
  backend "gcs" {
    prefix = "street-trainer"
  }
}

provider "google" {
  project = var.project
  region  = var.region
}

# Google Cloud services start switched off in a new project.
resource "google_project_service" "needed" {
  for_each           = toset(["run", "artifactregistry", "iam", "iamcredentials", "sts", "cloudresourcemanager"])
  service            = "${each.key}.googleapis.com"
  disable_on_destroy = false
}

# --- Storage: pictures go in, trained models come out. ---
resource "google_storage_bucket" "training" {
  name                        = "${var.project}-street-training"
  location                    = var.region
  uniform_bucket_level_access = true
  public_access_prevention    = "enforced"
}

# --- Registry: holds the Docker images that GitHub Actions builds. ---
resource "google_artifact_registry_repository" "images" {
  repository_id = "training"
  location      = var.region
  format        = "DOCKER"

  # Each image is a few gigabytes and storage is billed, so keep only the last two.
  cleanup_policies {
    id     = "keep-two"
    action = "KEEP"
    most_recent_versions {
      keep_count = 2
    }
  }
  cleanup_policies {
    id     = "delete-the-rest"
    action = "DELETE"
    condition {
      older_than = "86400s"
    }
  }
  depends_on = [google_project_service.needed]
}

# --- Identity: the training job runs as its own account, which can only touch the bucket. ---
resource "google_service_account" "trainer" {
  account_id   = "street-trainer"
  display_name = "Runs the training job"
  depends_on   = [google_project_service.needed]
}

resource "google_storage_bucket_iam_member" "trainer_files" {
  bucket = google_storage_bucket.training.name
  role   = "roles/storage.objectUser"
  member = google_service_account.trainer.member
}

# --- The job. Creating it runs nothing: you are billed only while an execution is running. ---
resource "google_cloud_run_v2_job" "trainer" {
  name                = "street-trainer"
  location            = var.region
  deletion_protection = false

  template {
    template {
      service_account = google_service_account.trainer.email
      # A run is stopped after this long, whatever happens. Together with one retry, this caps its cost.
      timeout     = "${var.max_hours * 3600}s"
      max_retries = 1

      containers {
        # Google's hello-world image, until GitHub Actions puts the real one in.
        image = "us-docker.pkg.dev/cloudrun/container/job:latest"
        args  = ["--data", "/bucket/pictures/street-v1.tar", "--out", "/bucket/runs/first"]

        resources {
          limits = merge({ cpu = "4", memory = "16Gi" }, var.gpu ? { "nvidia.com/gpu" = "1" } : {})
        }
        # The bucket shows up as a folder, so the training code needs no Google libraries.
        volume_mounts {
          name       = "bucket"
          mount_path = "/bucket"
        }
      }
      volumes {
        name = "bucket"
        gcs {
          bucket    = google_storage_bucket.training.name
          read_only = false
        }
      }
      dynamic "node_selector" {
        for_each = var.gpu ? [1] : []
        content {
          accelerator = "nvidia-l4"
        }
      }
      gpu_zonal_redundancy_disabled = var.gpu ? true : null
    }
  }

  lifecycle {
    # GitHub Actions changes the image on each deploy. Terraform should not put the old one back.
    ignore_changes = [template[0].template[0].containers[0].image, client, client_version]
  }
  depends_on = [google_project_service.needed, google_storage_bucket_iam_member.trainer_files]
}
