# ---------------------------------------------------------------------------
# Credentials: variables only, never committed. Supply them as TF_VAR_<name> environment
# variables (CI: repository secrets). `null` means "not provided".
# ---------------------------------------------------------------------------

variable "cloudflare_api_token" {
  type        = string
  description = "Cloudflare API token scoped to DNS:Edit on the vireek.com zone only."
  sensitive   = true
  default     = null
}

variable "supabase_access_token" {
  type        = string
  description = "Supabase personal access token (Management API)."
  sensitive   = true
  default     = null
}

variable "vercel_api_token" {
  type        = string
  description = "Vercel API token."
  sensitive   = true
  default     = null
}

# ---------------------------------------------------------------------------
# Cloudflare DNS. Empty by default: a fresh checkout plans NO changes.
# Fill `dns_records` from an export of the live zone, import each record, and require an
# empty plan before anything else. Never invent records.
# ---------------------------------------------------------------------------

variable "cloudflare_zone_id" {
  type        = string
  description = "Zone id of vireek.com. TODO(owner): copy from the Cloudflare dashboard."
  default     = ""
}

variable "dns_records" {
  type = map(object({
    name     = string
    type     = string
    content  = string
    ttl      = optional(number, 1)
    proxied  = optional(bool, false)
    priority = optional(number)
    comment  = optional(string)
  }))
  description = "DNS records keyed by a stable label (for example mx_primary). Exactly one SPF record per name."
  default     = {}

  validation {
    condition     = alltrue([for r in values(var.dns_records) : contains(["A", "AAAA", "CNAME", "MX", "TXT", "CAA", "SRV", "NS"], r.type)])
    error_message = "Unsupported record type."
  }

  validation {
    condition     = alltrue([for r in values(var.dns_records) : r.type != "MX" || r.priority != null])
    error_message = "MX records need a priority."
  }

  validation {
    condition = alltrue([
      for name in distinct([for r in values(var.dns_records) : r.name if r.type == "TXT" && startswith(r.content, "v=spf1")]) :
      length([for r in values(var.dns_records) : 1 if r.type == "TXT" && r.name == name && startswith(r.content, "v=spf1")]) == 1
    ])
    error_message = "More than one SPF (v=spf1) record for the same name. Merge them into one."
  }
}

# ---------------------------------------------------------------------------
# Supabase project settings (dashboard-only today). Disabled while null.
# NOT managed here: the project itself, database, migrations, functions, secrets.
# ---------------------------------------------------------------------------

variable "supabase_project_ref" {
  type        = string
  description = "Project reference (the subdomain of <ref>.supabase.co). TODO(owner)."
  default     = ""
}

variable "supabase_auth_settings" {
  type = object({
    site_url       = string
    uri_allow_list = list(string)
  })
  description = "Auth URL configuration. TODO(owner): copy the CURRENT dashboard values before enabling, or the first apply would change them."
  default     = null
}

# ---------------------------------------------------------------------------
# Vercel. Hosting of vireek.com is undecided (docs/adr/production-hosting.md), so this is
# off until the owner answers it. Customer landing-page domains are added at run time by the
# landing-domain edge functions and MUST NOT be listed here.
# ---------------------------------------------------------------------------

variable "vercel_team_id" {
  type        = string
  description = "Vercel team id, if the project is in a team."
  default     = null
}

variable "vercel_project_id" {
  type        = string
  description = "Vercel project id. TODO(owner)."
  default     = ""
}

variable "vercel_domains" {
  type        = list(string)
  description = "Vireek-owned domains assigned to the Vercel project (not customer domains)."
  default     = []
}
