# Remote state with locking is REQUIRED before anyone runs `plan` against real resources.
# This is a partial configuration: pass the real values with `-backend-config=backend.hcl`
# (see backend.hcl.example). Any backend that supports locking can replace this block.
# TODO(owner): choose the state backend and who may read it. State can contain resource
# attributes, so restrict access to it as you would a secret.
terraform {
  backend "s3" {}
}
