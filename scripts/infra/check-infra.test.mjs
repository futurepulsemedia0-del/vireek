// node --test scripts/infra/check-infra.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkDnsProtection, checkGitignore, checkLiterals, checkVariables, checkWorkflow, run, stripHclComments } from "./check-infra.mjs";

test("credential variables must be sensitive and default-free", () => {
  const ok = 'variable "api_token" {\n  type = string\n  sensitive = true\n  default = null\n}\nvariable "zone_id" {\n  default = "abc"\n}';
  assert.deepEqual(checkVariables(ok), []);
  assert.equal(checkVariables('variable "api_token" {\n  type = string\n}').length, 1);
  assert.equal(checkVariables('variable "api_token" {\n  sensitive = true\n  default = "x"\n}').length, 1);
  assert.equal(checkVariables('variable "db_password" {\n  sensitive = false\n}').length, 1);
});

test("comments do not hide or fake a rule", () => {
  assert.equal(stripHclComments('a = 1 # sensitive = true\n').includes("sensitive"), false);
  assert.equal(checkVariables('variable "api_token" {\n  # sensitive = true\n}').length, 1);
});

test("every cloudflare_record needs prevent_destroy", () => {
  const good = 'resource "cloudflare_record" "dns" {\n  lifecycle {\n    prevent_destroy = true\n  }\n}';
  const bad = 'resource "cloudflare_record" "dns" {\n  name = "x"\n}';
  assert.deepEqual(checkDnsProtection(good), []);
  assert.equal(checkDnsProtection(bad).length, 1);
});

test("workflows may plan but never apply/import/destroy", () => {
  assert.deepEqual(checkWorkflow("run: terraform plan -input=false\nrun: terraform validate", "w.yml"), []);
  for (const bad of ["terraform apply tfplan", "terraform apply -auto-approve", "terraform destroy", "terraform import a.b c", "tofu apply", "terraform state rm a.b", "run: x -auto-approve"]) {
    assert.equal(checkWorkflow(bad, "w.yml").length, 1, bad);
  }
  assert.deepEqual(checkWorkflow("# terraform apply is never run here", "w.yml"), []);
});

test("credential-looking literals are caught", () => {
  assert.equal(checkLiterals("token = \"sk_live_abcdefghijklmnop\"", "f").length, 1);
  assert.equal(checkLiterals("key = \"AKIAABCDEFGHIJKLMNOP\"", "f").length, 1);
  assert.equal(checkLiterals("-----BEGIN RSA PRIVATE KEY-----", "f").length, 1);
  assert.deepEqual(checkLiterals("zone = \"TODO(owner)\"", "f"), []);
});

test(".gitignore must keep state and variable files out", () => {
  assert.deepEqual(checkGitignore("*.tfstate\n.terraform/\nterraform.tfvars\n"), []);
  assert.equal(checkGitignore("node_modules\n").length, 3);
});

test("run(): flags committed state, tfvars and unsafe workflows in a sandbox repo", () => {
  const root = mkdtempSync(join(tmpdir(), "infra-"));
  mkdirSync(join(root, "infra", "terraform"), { recursive: true });
  mkdirSync(join(root, ".github", "workflows"), { recursive: true });
  writeFileSync(join(root, ".gitignore"), "*.tfstate\n.terraform/\nterraform.tfvars\n");
  writeFileSync(join(root, "infra/terraform/main.tf"), 'resource "cloudflare_record" "dns" {\n  lifecycle {\n    prevent_destroy = true\n  }\n}\n');
  assert.deepEqual(run(root), []);
  writeFileSync(join(root, "infra/terraform/terraform.tfvars"), "a = 1\n");
  writeFileSync(join(root, "infra/terraform/x.tfstate"), "{}");
  writeFileSync(join(root, ".github/workflows/t.yml"), "steps:\n  - run: terraform apply -auto-approve\n");
  const p = run(root).join("\n");
  assert.match(p, /variable files must not be committed/);
  assert.match(p, /state\/plan files/);
  assert.match(p, /forbidden Terraform command/);
});
