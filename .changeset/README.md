# Changesets

A pull request that changes the library, other than tests, includes one of these files. From the repository root:

```bash
npx changeset
```

The prompt asks for a patch, a minor, or a major bump, then a short summary. The release pull request on `main` turns that summary into the version and the changelog.
