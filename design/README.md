# DDX Connect hardened prototype

Open `ddx-connect-hardened.html` in a browser. The prototype starts at sign-in and preserves the original DDX visual system.

Use **Review hardened states** on the sign-in screen to enter the cold QR handoff and jump to the new recovery and sponsor states. Each screen is also directly addressable with a URL hash, for example:

- `#qrteaser` — signed-out badge scan
- `#connecting` — post-auth connection claim
- `#autherror` — expired code
- `#networkerror` — offline/pending sync
- `#qrerror` — invalid, self, and duplicate scans
- `#camdenied` — camera-permission fallback
- `#sponsor` — rapid sponsor capture

The prototype is self-contained apart from its Google Fonts request. All names and data shown are illustrative.
