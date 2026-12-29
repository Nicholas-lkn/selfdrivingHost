variable "project" {
  description = "Your Google Cloud project ID."
  type        = string
}

variable "region" {
  description = "Where everything lives. It must be a region where Cloud Run has L4 GPUs."
  type        = string
  default     = "us-central1"
}

variable "gpu" {
  description = "Give the job an L4 GPU. Off at first: try the whole pipeline on a processor, then switch it on."
  type        = bool
  default     = false
}

variable "max_hours" {
  description = "Stop a training run after this many hours. Cloud Run allows GPU jobs up to 12."
  type        = number
  default     = 2
  validation {
    condition     = var.max_hours > 0 && var.max_hours <= 12
    error_message = "Choose more than 0 and at most 12 hours."
  }
}

variable "github_repository_id" {
  description = "The number GitHub gave this repository: gh api repos/OWNER/NAME --jq .id"
  type        = string
  default     = "1514519468"
}
