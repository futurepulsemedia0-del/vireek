output "managed_dns_record_count" {
  description = "Number of DNS records managed by this configuration."
  value       = length(cloudflare_record.dns)
}

output "supabase_auth_settings_managed" {
  description = "Whether Supabase Auth URL settings are managed here."
  value       = length(supabase_settings.auth) > 0
}

output "managed_vercel_domains" {
  description = "Vercel domains managed here."
  value       = sort(keys(vercel_project_domain.this))
}
