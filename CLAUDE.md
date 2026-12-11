# Browser QA Rules

Use Playwright MCP for browser testing.

## Before testing
- Check whether the development server is running.
- Start it if necessary.
- Use localhost, never production.
- Use a dedicated test account.

## Testing
- Test all major user journeys.
- Test navigation and interactive elements.
- Test form validation.
- Test loading, empty, success, and error states.
- Check desktop and mobile layouts.
- Check browser console errors.
- Check failed network requests.

## After making code changes
- Test the affected functionality.
- Run relevant regression tests.
- Capture screenshots of failures.
- Report what passed and failed.

## After tests pass
- Build and run the Docker container: `docker compose up --build -d`.
- This replaces the running `portfolio-app` (frontend) and `portfolio-backend` containers; the site is served at http://localhost:8080 (override with `PORT`).
- Confirm the container is up (`docker compose ps`) and that http://localhost:8080 returns the app.
- If tests failed, fix them first; don't ship a broken build to the container.

## Safety
- Never delete production data.
- Never make real purchases.
- Never send real emails or external messages.
- Ask before performing destructive operations.
