# Training in the cloud

This folder teaches a small detector the seven kinds of things on the lab's streets: person,
cyclist, car, van, truck, cargo and barrier. The one on the site now was never taught cargo or barriers,
and it usually takes a cyclist for a person.

```
 your Mac                       GitHub                       Google Cloud
 npm run pictures  ──────────── upload ───────────────────▶  bucket: pictures/
 git push  ───────────────────▶ Actions: test, build  ─────▶ registry: Docker image
 gcloud run jobs execute  ─────────────────────────────────▶ job: starts, trains, stops
 street.onnx  ◀──────────────── download ──────────────────  bucket: runs/
```

| Part | Where | What it is for |
| --- | --- | --- |
| Pictures | `pictures/` | Drives the simulator, photographs it with the site's own car camera, and writes exact boxes |
| Training | `detector/` | Plain PyTorch. Reads one path and writes another, and knows nothing about any cloud |
| Image | `Dockerfile` | The training code with everything it needs, so it runs the same anywhere |
| Infrastructure | `infra/` | Terraform: the bucket, the registry, the job, and who may do what |
| Deploys | `../.github/workflows/training.yml` | Tests each pull request. After a merge, builds the image and updates the job |

The starting point is [D-FINE nano](https://huggingface.co/ustc-community/dfine-nano-coco), which already knows
everyday objects. Its licence, Apache-2.0, does not ask you to share your site's source, unlike the AGPL-3.0 of YOLOv10.

## What it costs

Prices for `us-central1` from [Google's list](https://cloud.google.com/run/pricing), read in December 2026.
Check them before you start.

| | |
| --- | --- |
| Training on a processor (4 CPUs, 16 GB) | about $0.37 an hour, after a monthly free amount of roughly 8 hours |
| Training with an L4 GPU | about $1.05 an hour, of which the GPU is $0.67 and has no free amount |
| Nothing running | only storage: the bucket, and up to two images of about 3.5 GB each |

A run stops itself after 2 hours (`max_hours`) and is retried at most once, so one mistake costs
about $4 at the very most.

## Set it up, once

Each step says what it does and why. Steps 1 to 5 start nothing that bills by the hour.

**1. Make an account, a project and a budget alert.** Sign up at [cloud.google.com/free](https://cloud.google.com/free),
create a project in the [console](https://console.cloud.google.com/projectcreate), and add a $20 budget under
[Budgets & alerts](https://console.cloud.google.com/billing/budgets). A project is a box that holds everything, so
deleting it deletes everything. A budget only sends email. It does not stop spending.

**2. Install the two tools and sign in.** `gcloud` talks to Google Cloud. Terraform makes the cloud match the files in `infra/`.

```sh
brew install --cask gcloud-cli
brew install hashicorp/tap/terraform
gcloud auth login                         # for the gcloud commands you type
gcloud auth application-default login     # for Terraform, which signs in separately
export PROJECT=your-project-id            # the ID, not the name. Set it again in each new terminal
gcloud config set project $PROJECT
```

**3. Make a bucket for Terraform's memory.** Terraform records what it created, so that it can change or remove
it later. That record cannot live in something Terraform has yet to create, so this one bucket is made by hand.

```sh
gcloud storage buckets create gs://$PROJECT-terraform --location=us-central1 \
  --uniform-bucket-level-access --public-access-prevention
```

**4. Create everything else.** Read the plan before you type `yes`: it lists each thing it will make.
If it complains that a service is not enabled, wait a minute and apply again. New projects switch services on slowly.

```sh
cd training/infra
terraform init -backend-config="bucket=$PROJECT-terraform"
terraform apply -var project=$PROJECT
```

**5. Connect GitHub.** Terraform printed four `github_variables`. Add each one under the repository's
[Actions variables](https://github.com/Nicholas-lkn/selfdrivingHost/settings/variables/actions). They are names,
not secrets: GitHub proves who it is with a signed note for each run (`infra/github.tf` explains how), so there
is no key to leak. Then start the [Training workflow](https://github.com/Nicholas-lkn/selfdrivingHost/actions/workflows/training.yml)
on `main` with "Run workflow". When it is green, the job has the real image.

## Train

**1. Make the pictures**, from the top folder of the repository. This needs Google Chrome.

```sh
npm install
npm run pictures -- --count 4000 --out training/data/street-v1
gcloud storage cp training/data/street-v1.tar gs://$PROJECT-street-training/pictures/
```

Every tenth street is kept back for testing. Give a new set a new name, so you can always tell which
pictures a model learned from.

**2. Try the whole pipeline on a processor.** The job starts without a GPU. A tiny run shows that the image, the bucket and
the permissions work, and fits in the free amount. `--args` replaces the job's usual arguments.

```sh
gcloud run jobs execute street-trainer --region us-central1 --wait \
  --args="--data,/bucket/pictures/street-v1.tar,--out,/bucket/runs/tiny,--limit,40,--rounds,1"
```

**3. Switch on the GPU and train.**

```sh
terraform -chdir=training/infra apply -var project=$PROJECT -var gpu=true
gcloud run jobs execute street-trainer --region us-central1 \
  --args="--data,/bucket/pictures/street-v1.tar,--out,/bucket/runs/v1,--rounds,20"
```

Google says a project gets three L4 GPUs automatically the first time it asks. Some people with new accounts
[report getting none](https://discuss.google.dev/t/cloud-run-l4-gpu-quota-stays-0-on-a-paid-account-auto-grant-never-fires-even-in-a-brand-new-project/393926).
If yours says there is no quota, see "Somewhere else" below.

**4. Watch it.** Open the job in the [console](https://console.cloud.google.com/run/jobs). Its logs have one line per round. `average_precision`
goes from 0 to 1 and should rise, and `pictures_per_second` tells you how long is left. To stop early:

```sh
gcloud run jobs executions list --job street-trainer --region us-central1
gcloud run jobs executions cancel EXECUTION --region us-central1
```

Progress is saved after every round. The same command with the same `--out` carries on from there.

**5. Get the model.**

```sh
gcloud storage cp -r gs://$PROJECT-street-training/runs/v1 training/runs/
```

`street.onnx` is the model. `report.json` says, for each kind, how many were there, found and invented, on streets it never saw.

## Somewhere else

The training code needs only Python, so nothing ties you to Google. On any machine, or in a Colab or Kaggle notebook with a GPU:

```sh
cd training
pip install -r requirements.txt
python -m detector.train --data data/street-v1.tar --out runs/v1
```

On AWS, the same image would go to ECR and run as a SageMaker training job or an AWS Batch job. Only `infra/` and the deploy
steps would be rewritten.

## Take it all down

```sh
gcloud storage rm -r "gs://$PROJECT-street-training/**"      # Terraform refuses to delete a bucket with files in it
terraform -chdir=training/infra destroy -var project=$PROJECT
```

Or [delete the project](https://console.cloud.google.com/iam-admin/settings), which removes everything, Terraform's own bucket included.

## Working on the code

```sh
cd training
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt pytest ruff
pytest && ruff check .
```

The pictures come from the simulator, so expect the detector to do well there and not on real photos.
