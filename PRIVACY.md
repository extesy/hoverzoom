# Privacy Policy for Hover Zoom+

*Last updated: December 20, 2026*

## Overview

Hover Zoom+ is an open-source browser extension for Chrome, Firefox, and Edge ([github.com/extesy/hoverzoom](https://github.com/extesy/hoverzoom)). It has **no backend servers, no analytics, no telemetry, and no tracking**.

Because there is no backend infrastructure, Hover Zoom+ does not—and cannot—collect, transmit, sell, or store any user data externally. All processing happens strictly inside your browser.

## Data Collection

Hover Zoom+ collects **no** user data of any kind, now or in the future, including:

- **Personally identifiable information** (such as name, address, email address, age, or identification number)
- **Health information** (such as heart rate data, medical history, symptoms, diagnoses, or procedures)
- **Financial and payment information** (such as transactions, credit card numbers, credit ratings, financial statements, or payment history)
- **Authentication information** (such as passwords, credentials, security questions, or PINs)
- **Personal communications** (such as emails, texts, or chat messages)
- **Location** (such as region, IP address, GPS coordinates, or information about things near your device)
- **Web history** (the list of web pages you have visited, along with associated data such as page title and time of visit)
- **User activity** (such as network monitoring, clicks, mouse position, scroll, or keystroke logging)
- **Website content** (such as text, images, sounds, videos, or hyperlinks)

## Local Storage & Network Requests

- **Browser storage:** Your extension preferences (including site blacklists/whitelists and plugin settings) are stored using the browser's `storage` API (`chrome.storage.sync`). If you have browser sync enabled, your browser vendor handles syncing those settings directly according to its own privacy policy. Site-specific values—such as banned media URLs and temporary session caches—are stored locally on your device (`chrome.storage.local` / `chrome.storage.session`).
- **Direct network requests:** When you hover over supported links or thumbnails, requests go directly from your browser to the websites and media hosts you are viewing solely to resolve and display full-size images, videos, and audio. No requests are ever sent to any server operated by Hover Zoom+.

## Permissions and Justifications

### Required Permissions

| Permission | Justification |
|---|---|
| `declarativeNetRequest` | Unblocks image zooming on websites that require special request headers and/or cookies. |
| `scripting` | Ability to open images in a new tab or a new window. |
| `storage` | App configuration, including blacklist or whitelist of sites. |
| `tabs` | Ability to open images in new tabs. |
| `unlimitedStorage` | App configuration, including blacklist or whitelist of sites, plus site-specific values like image URLs. |

### Optional Permissions

Optional permissions are not granted on installation and are requested only when you enable the corresponding feature in the extension options.

| Permission | Justification |
|---|---|
| `downloads` | Ability to download zoomed images and videos. |
| `history` | Ability to add viewed images to history. |

### Host Permissions

| Permission | Justification |
|---|---|
| `*://*/*` | This extension needs to process web page source code to be able to find all images that can be zoomed. |

## Data Usage Certifications

In accordance with browser store Developer Program Policies, we certify that:

- We do not sell or transfer user data to third parties, outside of the approved use cases.
- We do not use or transfer user data for purposes that are unrelated to the extension's single purpose.
- We do not use or transfer user data to determine creditworthiness or for lending purposes.

## Open Source

Hover Zoom+ is fully open source. You can inspect the complete source code at any time at [https://github.com/extesy/hoverzoom](https://github.com/extesy/hoverzoom).

## Changes to This Policy

If this privacy policy is updated, the changes will be published in this file with an updated "Last updated" date above.

## Contact

If you have any questions about this privacy policy or the extension's privacy practices, please open an issue at [https://github.com/extesy/hoverzoom/issues](https://github.com/extesy/hoverzoom/issues).
