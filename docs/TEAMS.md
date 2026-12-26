# PRScope teams

The public client includes an opt-in local review database. Choose History and save the latest browser review. Reopening a snapshot runs the analysis again. Local entries include the code, and are visible to anyone using that browser profile. Remove stored snapshots before sharing a computer.

## Enable the managed backend

1. Use a dedicated Supabase project. Apply supabase/migrations/202612270001_reviews.sql in the SQL editor once. Row level security restricts each workspace to its owner and readers granted by the owner.
2. Configure the GitHub provider in Supabase Auth. Register a GitHub OAuth App with the callback shown in Supabase. Keep the client secret in the provider settings. Set the site URL and permitted redirect to https://nikhilsaini5490.github.io/prscope/ for this deployment.
3. Set repository Actions variables PRSCOPE_URL and PRSCOPE_KEY to the project HTTPS URL and sb_publishable_ key. Run Publish PRScope on main. The official build defaults to the PRScope public connection. Forks should replace both defaults before publishing. Email sign-in and GitHub appear only when enabled in Auth.
4. Sign in under History before starting a review. OAuth navigation discards unsaved edits. Save a local snapshot first if needed. Reopen History after the redirect. Each user can grant read access to another signed-in user's member ID. This covers every team summary they share, including previous ones. Revoke removes future access. Only titles, results and method counts are shared with the database, plus owner and timestamp. Check for sensitive details in titles.

Before letting customers use it, verify access with two accounts. Confirm the second user cannot see the first user's summaries before a grant, can read but cannot delete them after a grant, and loses read access after revocation.

## Pull request automation

The review job runs with read access. A separate workflow publishes one summary comment on the matching open pull request after the review finishes. It checks the head commit, skips stale runs and updates the bot's existing comment. It reads metadata only. It never checks out contributor code or opens artifacts with a write token. Fork approvals and organization policy can restrict runs.

For private projects use the Windows folder picker with an authenticated local clone. Browser PR import is public only. The GitHub login feature does not request write access to customer repositories.

## GitHub PR links on Windows

Install GitHub CLI and run `gh auth login` with access to the target repository. From a trusted PRScope checkout run `.\Review-PR.ps1 -Url (Read-Host 'Paste GitHub PR URL')`. Add `-Module examples/shop` for a nested module. Both public and private PRs use your local GitHub credentials. Fetching full commit history can take time. The script compares the merge base to a checked PR revision without checking out or running contributor code. Stop with Ctrl+C. The temporary Git directory is removed on normal exit. The latest report under reports/ can contain private source and replaces the previous review. Keep it private.
