# Third-party notices

EVE is licensed under the MIT License (see `LICENSE`). Release APKs bundle the following
third-party executables as native libraries (not stored in this repository):

- **OpenCode 2.7.0** — OpenCode contributors, MIT License.
  Source: https://github.com/sst/opencode
- **ripgrep 16.0.0** (arm64 Android build, shipped as `libripgrep.so`) — Copyright (c)
  Andrew Gallant. Dual-licensed under MIT or the Unlicense.
  Source: https://github.com/BurntSushi/ripgrep

Runtime-fetched assets (not bundled, loaded only when the feature is used):

- **Leaflet 1.9.4** — BSD-2-Clause, loaded from `unpkg.com` by the map screen.
- **OpenStreetMap raster tiles** — © OpenStreetMap contributors, ODbL 1.0; the map shows the
  required attribution. Details and tile-usage policy: [`NOTICES-OSM.md`](NOTICES-OSM.md).
- **Inter** and **JetBrains Mono** fonts — SIL Open Font License 1.1 (bundled via
  `@expo-google-fonts/*`).

The npm dependencies bundled into the JavaScript build retain their own licenses; see the
respective packages in `node_modules`.
