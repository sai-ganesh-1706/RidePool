# 🚗 RidePool — Campus & Hostel Ride Sharing

**RidePool** is a full-stack mobile application built for college and hostel students to share auto-rickshaw and cab rides, automatically get matched with verified local drivers, coordinate in real-time ride chat, and split fares transparently via UPI QR or cash.

---

## 📱 Application Screenshots

| Ride Board | Smart Ride Matching | Verified Drivers Directory |
| :---: | :---: | :---: |
| <img src="docs/screenshots/ride-board.jpg" width="240" alt="Ride Board" /> | <img src="docs/screenshots/new-ride-match.jpg" width="240" alt="Smart Ride Matching" /> | <img src="docs/screenshots/drivers.jpg" width="240" alt="Drivers Directory" /> |
| Filter active rides by destination, view seat availability, and post new rides. | Detects open rides on the same route within ±30 min before creating a duplicate. | Searchable directory of verified auto/cab drivers with ratings and one-tap calling. |

| Matched Ride Details | Complete Ride & Split Fare | Fare & Settlement Tracking | Rate Driver |
| :---: | :---: | :---: | :---: |
| <img src="docs/screenshots/ride-details-matched.jpg" width="210" alt="Matched Ride Details" /> | <img src="docs/screenshots/complete-ride-split.jpg" width="210" alt="Complete Ride and Split Fare" /> | <img src="docs/screenshots/fare-settlement.jpg" width="210" alt="Fare Settlement" /> | <img src="docs/screenshots/rate-driver.jpg" width="210" alt="Rate Driver" /> |
| Assigned driver card, one-tap call, rider roster, ride chat, and fare completion. | Organiser enters total fare paid with quick presets and live per-rider split preview. | Tracks collection progress, organiser UPI QR display, and per-rider payment status. | Post-ride 5-star rating and optional review for the assigned driver. |

---

## ✨ Core Features

1. **Smart Ride Discovery & Matching**
   - Students post a ride specifying pickup, destination, departure time, max riders (`2–4`), and optional meeting notes.
   - Before creating a new ride, the app queries `/api/rides/suggestions` for active rides on the exact same route within **±30 minutes** that still have open seats, prompting the student to join an existing ride instead of splitting demand.
2. **Automatic Driver Assignment**
   - When a **2nd rider joins**, the ride transitions from `OPEN` to `MATCHED` and the server automatically assigns the best available verified driver.
   - If riders leave and the count drops below `2`, the ride reverts to `OPEN` and releases the assigned driver.
3. **One-Tap Driver & Co-Rider Calling**
   - Matched riders see the assigned driver's name, vehicle type/number, rating, and phone number with a one-tap **Call** action.
   - Organisers can also swap the assigned driver or coordinate with co-riders directly.
4. **Real-Time Per-Ride Group Chat**
   - Socket.IO-powered group chat scoped to each ride's joined members, with persistent message history in PostgreSQL.
5. **Exact Fare Splitting & Settlement**
   - The ride organiser enters the total fare paid to the driver; the backend splits it into whole-rupee shares.
   - Riders can scan the organiser's **UPI QR code** (or copy/share the UPI ID) or pay in **Cash**, then submit a payment claim (with optional last 4 digits of the UPI UTR) for the organiser to confirm.
6. **Driver Directory, Ratings & Admin Moderation**
   - Students can browse drivers and submit new drivers (unverified until approved).
   - Riders who completed a ride with a driver can submit a 1–5 star rating and review.
   - Admins log in through the same auth screen (controlled via `ADMIN_EMAILS`) and access an admin dashboard to verify or reject pending drivers.
7. **College Email OTP Verification & Password Reset**
   - Verifies student email ownership on signup (and unverified login) with a 6-digit OTP sent via Brevo, plus self-service **Forgot Password / Reset Password**.
8. **Push Notifications & Live Ride Updates**
   - Native permission prompt on Android/iOS, automatic Expo Push Token sync, and instant notifications for ride matches, co-rider joins/leaves, driver changes, fare splits, payment claims, and chat messages — with tap-to-open deep linking.

---

## 🏗️ System Architecture

```
┌─────────────────────────────┐         HTTPS / REST (Axios)         ┌──────────────────────────────────┐
│   Expo React Native App     │ ───────────────────────────────────► │     Express.js REST API          │
│   (expo-router + Context)   │                                      │     (Zod + Helmet + RateLimit)   │
│                             │ ◄─────────────────────────────────── │                                  │
│   • SecureStore JWT auth    │         WebSockets (Socket.IO)       │  • Row-locked Transactions       │
│   • Expo Push + Deep Links  │ ───────────────────────────────────► │  • Driver Auto-Assignment        │
│   • Pure-JS UPI QR renderer │                                      │  • Real-Time Chat & Ride Sync    │
└─────────────────────────────┘                                      │  • Stale Ride & Msg Cleanup Cron │
              ▲                                                      └───────────┬──────────────┬─────────┘
              │                                                                  │ Prisma ORM   │ HTTPS
              │ FCM v1                                                           ▼              ▼
┌─────────────────────────────┐                                      ┌──────────────────┐  ┌──────────────────┐
│   Expo Push Service         │ ◄─────────────────────────────────── │  PostgreSQL      │  │  Brevo HTTP API  │
│   (Notification Delivery)   │                                      │  (Neon Pooled)   │  │  (Email OTPs)    │
└─────────────────────────────┘                                      └──────────────────┘  └──────────────────┘
```

### Repository Structure

```text
ridepool/
├── docs/screenshots/              # Application screenshots for documentation
├── render.yaml                    # Render Blueprint for one-click API deployment
├── server/                        # Node.js (ESM) + Express + Prisma + Socket.IO
│   ├── prisma/
│   │   ├── schema.prisma          # PostgreSQL data model & indexes
│   │   └── seed.js                # Campus locations & sample drivers
│   └── src/
│       ├── app.js                 # Express middleware, /health, route mounting
│       ├── server.js              # HTTP server, Socket.IO setup, graceful shutdown
│       ├── config/                # Zod env validation (env.js), Prisma client
│       ├── jobs/                  # Background stale ride expiry & 14-day chat pruning
│       ├── middleware/            # JWT auth, Zod validation, rate limiters, error handler
│       ├── utils/                 # ApiError, asyncHandler, JWT, 60s authCache, Brevo email, Expo push
│       └── modules/               # Feature modules: auth, rides, drivers, locations, chat
│           └── <module>/          # *.routes.js → *.controller.js → *.service.js (+ *.schema.js)
└── mobile/                        # Expo SDK 57 (React Native 0.86) + expo-router
    ├── app/                       # File-based routes: (auth) [incl. verify-email, forgot-password], (tabs), (admin), ride/*, driver/*
    └── src/
        ├── api/                   # Axios client with cold-start warm-up & Socket.IO client
        ├── components/            # Reusable UI primitives + ride/* domain components
        ├── context/               # AuthContext (SecureStore token + push token sync)
        ├── hooks/                 # useApi, useKeyboardOverlap
        ├── theme/                 # Light/dark theme tokens & useThemedStyles
        └── utils/                 # Formatting, NPCI UPI URL builder (upi.js), push registration
```

---

## ⚙️ Engineering Highlights

### 1. Concurrency Control with Row-Level Locking
Ride state transitions (`join`, `leave`, `cancel`, `complete`, `setDriver`, `updateFare`, `claimPayment`, `setPayment`) are executed inside Prisma transactions using PostgreSQL row-level locks (`fetchRideForUpdate` in `server/src/modules/rides/rides.service.js`):
- `SELECT id FROM rides WHERE id = $1 FOR UPDATE` serializes concurrent mutations on the same ride (e.g., two students racing for the last seat, or a cancellation racing a join).
- `pickAvailableDriver` and `setRideDriver` also lock the target `drivers` row (`FOR UPDATE`) and re-check availability within ±30 minutes so two concurrent rides cannot double-book the same driver.
- This avoids `SERIALIZABLE` isolation retry aborts under load while guaranteeing seat-count invariants and consistent `OPEN` ↔ `MATCHED` driver assignment.

### 2. Driver Auto-Assignment & Timezone/Overlap Guards
When a ride reaches 2+ riders (`MIN_RIDERS_FOR_MATCH`), `pickAvailableDriver` selects the best verified, active driver:
- Excludes any driver already assigned to an active ride within **±30 minutes** of the departure time.
- Ranks candidates by `avgRating` descending (defaulting unrated drivers to `3.5` so new drivers still get fair exposure), breaking ties by fewest `totalRides` and then alphabetically.
- **IST Daily Quota (`startOfIstDay`)**: Computes midnight in `Asia/Kolkata` (`UTC+05:30`) so the 5-rides/day limit resets at midnight IST regardless of server UTC clock.
- **Overlapping Ride Guard (`assertNoOverlappingRide`)**: Prevents a student from creating or joining multiple active rides within ±30 minutes of each other.

### 3. Email OTP Verification & Password Reset (Brevo)
- **Cryptographic Storage**: 6-digit OTPs (`crypto.randomInt`) are never stored in plaintext — `EmailOtp` stores a `SHA-256` hash (`email:code`) verified with `crypto.timingSafeEqual`.
- **Abuse Controls**: 10-minute TTL, max `5` wrong attempts per code, `60s` resend cooldown, IP brute-force rate limiting (`credentialsLimiter`), and non-enumerating `/forgot-password` responses.
- **Serverless-Friendly Delivery**: Uses Brevo's HTTPS API (`server/src/utils/email.js`) via native `fetch` (zero SMTP port issues on cloud hosts).

### 4. Push Notifications & Deep Linking
- **Native Registration**: `mobile/src/utils/notifications.js` configures the Android notification channel, prompts for OS permission, and syncs the Expo Push Token via `PATCH /api/auth/push-token` (cleared on logout).
- **Resilient Dispatch**: `server/src/utils/notifications.js` sends chunked payloads (100/batch) to Expo's Push API (`FCM v1`) fire-and-forget, and automatically prunes stale `DeviceNotRegistered` tokens from PostgreSQL.
- **Deep Linking**: Tapping a notification routes directly to `/ride/[id]` or `/ride/[id]/chat` via `expo-notifications` response listeners in `mobile/app/_layout.js`.

### 5. Exact Integer Fare Splitting & UPI QR Settlement
- **Zero-rounding-loss split** (`splitFare`): Each co-rider pays `Math.floor(totalFare / riderCount)` in whole rupees, and the organiser (who paid the driver) absorbs any remainder (`totalFare - riderShare * (riderCount - 1)`), ensuring shares always sum to the exact `totalFare`.
- **Payment State Machine**: `PENDING` → `SUBMITTED` (rider claims UPI with optional 4-digit UTR or Cash) → `PAID` (organiser verifies receipt; organiser can also mark/unmark directly).
- **Expo Go Compatible QR Rendering**: `UpiQrCode.js` builds a pure-JS QR matrix using the `qrcode` library and renders it with React Native `<View>` cells, avoiding native SVG dependencies so it works out of the box in Expo Go.

### 6. Privacy & Role-Based Serialization
`rides.serializer.js` enforces field-level privacy on every ride response:
- **Driver phone numbers** are stripped unless the ride is `MATCHED` or `COMPLETED` *and* the viewer is a joined member.
- **Organiser UPI IDs** are only exposed to joined members of that ride.
- **Admin roles** are synced from `ADMIN_EMAILS` on every login/registration (`auth.service.js`), and student-only fields (hostel block, room number, UPI ID) are hidden on the Admin Profile screen.

### 7. Campus-NAT-Aware Rate Limiting & Auth Caching
Students on a shared campus Wi-Fi network often share a single public IP:
- **Per-user rate limiting** (`server/src/middleware/rateLimiter.js`): Authenticated endpoints key by `user:<id>` (`120 req/min` general, `30 req/min` writes), while unauthenticated `/api/auth` routes use IP-based brute-force limits (`30 attempts / 15 min`), and `/api` has a high `1500 req / 15 min` IP safety net.
- **In-memory Auth Cache** (`server/src/utils/authCache.js`): Caches active user lookups with a 60-second TTL (bounded to 5,000 entries) so authenticated requests don't hit PostgreSQL on every call.

### 8. Real-Time Ride Sync & Chat Hardening
`server/src/modules/chat/chat.socket.js` secures Socket.IO connections with:
- JWT verification during the socket handshake (`socket.handshake.auth.token`) and a per-user cap of `5` concurrent socket connections.
- Bounded in-memory fixed-window rate limiters (`20` room joins/min, `15` messages/10s per user).
- Membership verification (`assertRideMember`) before joining `ride:<id>` chat rooms, with acknowledgement callbacks for instant optimistic UI confirmation.
- **Live Ride Invalidation**: `watch_ride` / `unwatch_ride` rooms broadcast `ride_updated` events whenever riders join/leave, drivers change, fares split, or payments update.

### 9. Cold-Start Resilience & Background Retention Cleanup
- **Server & DB Warm-Up**: `warmUpServer()` in `mobile/src/api/client.js` pings `GET /health?db=1` on app launch so free-tier Render instances and serverless Neon Postgres wake up while the user is still on the login screen.
- **Stale Ride Expiry & Message Pruning**: `startRideExpiryJob()` runs every 5 minutes to cancel stale `OPEN` rides (>60 min past departure) and prune `Message` rows from `COMPLETED`/`CANCELLED` rides older than 14 days to keep database size bounded.
- **Graceful Shutdown**: `server.js` handles `SIGTERM` / `SIGINT`, stops the expiry timer, closes Socket.IO and HTTP connections, and disconnects Prisma cleanly.

---

## 🚀 Getting Started

### 1. Backend Setup

```bash
cd server
npm install
cp .env.example .env   # Configure DATABASE_URL, DIRECT_URL, JWT_SECRET, etc.
npm run db:push        # Push Prisma schema to PostgreSQL
npm run db:seed        # Seed campus locations and sample drivers
npm run dev            # Starts API + Socket.IO on http://localhost:4000
```

Key environment variables in `server/.env`:
- `DATABASE_URL` / `DIRECT_URL`: PostgreSQL connection strings (pooled + direct for Prisma).
- `JWT_SECRET`: Secret key (minimum 16 characters).
- `ALLOWED_EMAIL_DOMAIN` *(optional)*: Restricts registration to a college domain (e.g. `iiits.in`).
- `ADMIN_EMAILS` *(optional)*: Comma-separated list of admin email addresses.
- `BREVO_API_KEY` / `BREVO_SENDER_EMAIL` *(optional)*: Enables Brevo Email OTP verification & password reset.

### 2. Mobile App Setup (Expo Go)

```bash
cd mobile
cp .env.example .env   # Set EXPO_PUBLIC_API_URL=http://<your-LAN-IP>:4000
npm install
npx expo start
```

> **Note:** Physical devices cannot reach `localhost`. Use your machine's LAN IP (and allow port `4000` in your firewall) or point `EXPO_PUBLIC_API_URL` to a deployed API URL.

### 3. Deploying the API (Render)

1. Push the repository to GitHub.
2. In Render, choose **New → Blueprint** (uses `render.yaml`).
3. Set `DATABASE_URL`, `DIRECT_URL`, and optionally `ALLOWED_EMAIL_DOMAIN` and `ADMIN_EMAILS`.
4. Verify deployment at `https://<your-service>.onrender.com/health`.

### 4. Building an Android APK (EAS)

```bash
cd mobile
npm i -g eas-cli && eas login && eas init
# Update eas.json with your HTTPS EXPO_PUBLIC_API_URL
npm run build:apk
```
