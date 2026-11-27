# Branding

![Branding settings](screenshots/07-branding.png)

Open:

```text
/manage/settings/branding
```

Set:

- company name;
- tagline;
- logo URL;
- primary colour;
- support URL.

The header, mark, page title and support link use the values. Saving also updates Keycloak realm localization:

```text
brandName
brandColor
brandTagline
brandLogoUrl
```

so the Keycloak login page uses the same brand.

## Env fallback

```bash
BRAND_NAME="Identity Console for Keycloak"
BRAND_TAGLINE="Account center and simplified admin for Keycloak"
BRAND_COLOR="#2563eb"
BRAND_LOGO_URL=""
BRAND_SUPPORT_URL=""
```

Database branding wins. **Reset to env** removes the row and clears login localization.
