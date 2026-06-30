# Spam Risk Reviewer runx Skill

This package implements a deterministic runx skill for reviewing outbound
messaging risk before a campaign is sent. It is read-only, fixture-backed, and
does not send messages or touch private data.

## What It Checks

- Consent basis and source of recipient addresses.
- Commercial content and unsubscribe requirements.
- Sender identity, domain alignment, and deceptive copy patterns.
- Campaign volume, rate limiting, and suppression-list controls.
- Sensitive-topic or misleading-pressure signals.

## Verification

The package includes three harness cases:

- `allowed-product-update.json`: opt-in product update, expected low risk.
- `high-risk-cold-outreach.json`: scraped cold outreach, expected blocked.
- `missing-consent-newsletter.json`: newsletter with partial controls, expected
  revision before sending.

Generated proof artifacts are written under `artifacts/` by the local proof
script.
