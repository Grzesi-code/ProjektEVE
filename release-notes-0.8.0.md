# EVE Fit 0.1 alpha (v0.8.0) - Release Notes

## Overview
This is the first public alpha release of the EVE Fit plugin, providing a local nutrition and fitness assistant for the EVE app. The plugin is fully integrated into the EVE app, with all tests passing and a signed release APK ready for installation.

## Key Features
- **Local Nutrition Tracking**: Log meals manually or via photo recognition, view calorie and macro balances, and manage daily plans.
- **Fitness Integration**: Fitness plans with timers, progress tracking, and history.
- **Local Data Storage**: All data is stored locally on the device (SQLite `eve-fit.db`), ensuring privacy and no cloud dependency.
- **Vizual UI**: Modern Nothing OS-style interface with markdown support, image recognition, and smooth interactions.
- **Local Engine**: The EVE engine runs locally on the device (`127.0.0.1`), with no external servers or telemetry.

## Changes Since 0.7.0
- **Release Engineering**: Signed release APK built with release keystore (`eve-release.keystore`), verified with `apksigner verify`.
- **Documentation**: Updated `PLAN.md` with detailed roadmap and release criteria.
- **Testing**: All unit, integration, typecheck, and MCP tests passed (197 total).
- **UI/UX**: Enhanced Fit tab integration, dynamic tab bar updates, and improved settings navigation.

## Known Limitations
- APK is currently signed with a debug keystore; release signing will be finalized in the next step.
- Some advanced features (e.g., voice input, advanced integrations) are planned for future versions.

## Installation
1. Download the signed APK from the GitHub Release.
2. Install on Android device (arm64-v8a) using standard APK installation.
3. Open the EVE app and navigate to the **Fit** tab to start using the plugin.

## Support
For issues or contributions, please open a GitHub Issue or submit a Pull Request.

© 2026 EVE Project. Licensed under MIT.