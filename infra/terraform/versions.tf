terraform {
  required_version = ">= 1.6.0"

  required_providers {
    cloudflare = {
      source  = "cloudflare/cloudflare"
      version = "~> 4.40" # TODO(owner): [VERIFY] pin to the version you import with; v5 renamed resources.
    }
    supabase = {
      source  = "supabase/supabase"
      version = "~> 1.0" # TODO(owner): [VERIFY] pin after checking `supabase_settings` against your project.
    }
    vercel = {
      source  = "vercel/vercel"
      version = "~> 2.0" # TODO(owner): [VERIFY]
    }
  }
}
