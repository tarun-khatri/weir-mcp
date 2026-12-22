# Submitting the Weir plugin to the Dify Marketplace

One pull request to https://github.com/langgenius/dify-plugins adds one file:
`weirapp/weir/weir-<version>.difypkg`. New versions are added the same way, with a higher `version`
in `manifest.yaml`.

1. Run the tests: `python -m unittest discover -s tests`.
2. Package this folder with `dify plugin package dify/weir` (or zip it without `tests/`, `SUBMIT.md`
   and `.difyignore`), and name the file `weir-<version>.difypkg`.
3. Before the pull request, check the package against the marketplace's own rules:
   https://github.com/langgenius/dify-marketplace-toolkit . Since autumn 2026 the manifest needs
   `repo` and `contact`, `dify_plugin` must be at least 0.9.0, and the README must hold the source
   link, the setup steps and what the plugin connects to.
4. Fill in the pull request template completely; an automatic check reads it.
