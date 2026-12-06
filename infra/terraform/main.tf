# ---------------------------------------------------------------------------
# Cloudflare DNS (vireek.com). Every record is protected from destruction: removing a
# mail-authentication record (MX, SPF, DKIM, DMARC) breaks email, so deleting any record
# is a deliberate two-step change (remove prevent_destroy in a reviewed PR, then plan).
# ---------------------------------------------------------------------------
resource "cloudflare_record" "dns" {
  for_each = var.dns_records

  zone_id  = var.cloudflare_zone_id
  name     = each.value.name
  type     = each.value.type
  content  = each.value.content
  ttl      = each.value.proxied ? 1 : each.value.ttl
  proxied  = each.value.proxied
  priority = each.value.priority
  comment  = each.value.comment

  lifecycle {
    prevent_destroy = true

    precondition {
      condition     = var.cloudflare_zone_id != ""
      error_message = "cloudflare_zone_id must be set when dns_records is not empty."
    }
  }
}

# ---------------------------------------------------------------------------
# Supabase Auth URL configuration. Created only when supabase_auth_settings is set.
# ---------------------------------------------------------------------------
resource "supabase_settings" "auth" {
  count = var.supabase_auth_settings == null ? 0 : 1

  project_ref = var.supabase_project_ref
  auth = jsonencode({
    site_url       = var.supabase_auth_settings.site_url
    uri_allow_list = join(",", var.supabase_auth_settings.uri_allow_list)
  })

  lifecycle {
    prevent_destroy = true

    precondition {
      condition     = var.supabase_project_ref != ""
      error_message = "supabase_project_ref must be set when supabase_auth_settings is set."
    }
  }
}

# ---------------------------------------------------------------------------
# Vercel project domains (Vireek-owned only).
# ---------------------------------------------------------------------------
resource "vercel_project_domain" "this" {
  for_each = toset(var.vercel_domains)

  project_id = var.vercel_project_id
  team_id    = var.vercel_team_id
  domain     = each.value

  lifecycle {
    precondition {
      condition     = var.vercel_project_id != ""
      error_message = "vercel_project_id must be set when vercel_domains is not empty."
    }
  }
}
