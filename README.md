# tuckline

[![License: Apache-2.0](https://img.shields.io/badge/License-Apache%202.0-blue.svg)](https://github.com/nlamirault/tuckline/blob/main/LICENSE)
[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/nlamirault/tuckline/badge)](https://scorecard.dev/viewer/?uri=github.com/nlamirault/tuckline)
[![CII Best Practices](https://bestpractices.coreinfrastructure.org/projects/xxxxxx/badge)](https://bestpractices.coreinfrastructure.org/projects/xxxxxxx)

## Features

## Deploy

The game is served by Cloudflare Workers Static Assets. On each push to `main`, Cloudflare Workers Builds runs `npx wrangler deploy` at the repository root,
which reads [wrangler.jsonc](wrangler.jsonc): it uploads `src/`, except the files listed in [src/.assetsignore](src/.assetsignore), and serves them on <https://tuckline.flipstim.xyz>.

To serve the game locally the same way, run:

```shell
npx wrangler@4 dev
```

## Contributing

Contributions are welcome! Please feel free to submit a Pull Request.
See [CONTRIBUTING](CONTRIBUTING.md)

## License

See [LICENSE](LICENSE)
