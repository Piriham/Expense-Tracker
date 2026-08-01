# EaseExpense — Full App Flow & Architecture (Interview Guide)

> A single document you can read before an interview to explain **exactly** how
> this app works end-to-end: what each frontend file does, how a user enters the
> app, and how every request travels from the React Native frontend, through the
> Kong API gateway, into the Spring Boot microservices, and back.

---

## 1. What the product does (the elevator pitch)

**EaseExpense** is an AI expense tracker. Instead of typing in every expense, the
app **listens for incoming bank/payment SMS messages** on the Android phone,
sends each SMS to the backend, and a **Large Language Model (Mistral)** extracts
the `amount`, `merchant`, and `currency`. Those parsed expenses show up in the
app automatically — **zero manual entry**.

Two halves of the codebase:

| Repo folder | Role | Stack |
|---|---|---|
| `expense-tracker-rn-main` | **Frontend** (this repo) | React Native 0.79 + TypeScript |
| `expense-tracker-app-main` | **Backend** | Spring Boot microservices + Kong + Kafka + MySQL, all via Docker Compose |

---

## 2. The 10,000-foot architecture

```
                             ANDROID DEVICE / EMULATOR
   ┌───────────────────────────────────────────────────────────────────────┐
   │  React Native App (JS/TS)                                              │
   │                                                                       │
   │   App.tsx ── Navigation (Splash→Login→SignUp→Home)                    │
   │      │                                                                │
   │      └── SMS listener  ◄──── DeviceEventEmitter ◄── SmsListenerModule │
   │                                                     (native Java)     │
   │   Screens call fetch() with a Bearer JWT                              │
   └───────────────────────────────────┬───────────────────────────────────┘
                                        │ HTTP (http://10.0.2.2:8000)
                                        ▼
   ┌───────────────────────────────────────────────────────────────────────┐
   │  KONG API GATEWAY  (port 8000)  — single entry point                  │
   │  Routes by path prefix + runs the custom-auth Lua plugin:             │
   │    /auth/v1     → auth-service     (NOT protected — this IS auth)     │
   │    /user/v1     → user-service     (protected)                       │
   │    /expense/v1  → expense-service  (protected)                       │
   │    /v1/ds       → ds-service       (protected)                       │
   └───────┬───────────────┬───────────────┬───────────────┬───────────────┘
           ▼               ▼               ▼               ▼
     auth-service    user-service    expense-service    ds-service
       (9898)          (9810)           (9820)            (8010)
           │               │               │               │
           └───────────────┴──────┬────────┴───────────────┘
                                   ▼
                         MySQL 8.3  (one DB per service)
                                   ▲
                                   │  (async events)
              ds-service ──► Kafka ──► expense-service  (persists LLM output)
                                   │
              ds-service ──► Mistral LLM API (parses the SMS text)
```

**Why a gateway + microservices?** Each concern (auth, users, expenses, AI
parsing) is an independently deployable service. Kong gives us **one URL** for
the mobile client and a **single place to enforce authentication**, so each
service doesn't re-implement token checking.

---

## 3. The frontend, file by file

All app code lives under `src/app`. Supporting/native files are at the repo root
and under `android/`.

### Entry & shell
| File | What it does |
|---|---|
| `index.js` | Native entry point. Registers `<App/>` as the root component via `AppRegistry`. |
| `App.tsx` | **Root component.** (1) Sets up the navigation stack (Splash→Login→SignUp→Home). (2) Requests `RECEIVE_SMS` permission and subscribes to the native `onSMSReceived` event, forwarding each SMS to `/v1/ds/message`. |
| `app.json` | App name (`expenseFrontend`) used by native registration. |

### Config & types
| File | What it does |
|---|---|
| `src/app/config/config.ts` | Exports `SERVER_BASE_URL = http://10.0.2.2:8000`. `10.0.2.2` is the emulator's alias for the host machine's localhost (where Kong runs). |
| `src/app/dto/ExpenseDto.ts` | TypeScript shape of one expense row in the UI. |
| `src/app/dto/UserDto.ts` | TypeScript shape of the logged-in user's profile. |
| `src/app/theme/theme.ts` | Central design tokens (colors, spacing, typography) — an iOS-style dark palette. |

### API service layer (talks to the backend)
| File | What it does |
|---|---|
| `src/app/api/LoginService.ts` | `isLoggedIn()` — pings `/auth/v1/ping`; treats a UUID response body as "token valid". |
| `src/app/api/userService.ts` | `getCurrentUser()` — GETs `/user/v1/getUser` and returns the profile. |

### Reusable components
| File | What it does |
|---|---|
| `src/app/components/CustomText.tsx` | Wrapper over `<Text>` enforcing a default font/color everywhere. |
| `src/app/components/CustomBox.tsx` | Card container with a faux offset drop-shadow (two stacked boxes). |
| `src/app/components/Heading.tsx` | The "Your Recent Spends" title card. |
| `src/app/components/Expense.tsx` | One expense row: icon + merchant + date + amount. |

### Screens (pages)
| File | What it does |
|---|---|
| `src/app/pages/SplashScreen.tsx` | First screen. Checks token validity, then `replace()`s to Home or Login. |
| `src/app/pages/Login.tsx` | Username/password → `/auth/v1/login`; stores tokens; also auto-skips if already logged in and tries a silent refresh. |
| `src/app/pages/SignUp.tsx` | Registration → `/auth/v1/signup`; backend returns tokens so the user is logged in immediately. |
| `src/app/pages/Home.tsx` | Authenticated landing screen; composes `<Header/>` + `<Spends/>`. |
| `src/app/pages/Header.tsx` | Top bar (logo, title, avatar). Avatar opens the profile modal. |
| `src/app/pages/Profile.tsx` | Modal showing name/email; **Logout** clears token and resets to Login. |
| `src/app/pages/Spends.tsx` | Fetches `/expense/v1/getExpense`, normalizes rows, renders the list (loading/error/success states). |

### Native Android (the SMS superpower)
| File | What it does |
|---|---|
| `android/.../SmsListenerModule.java` | Registers a `BroadcastReceiver` for `SMS_RECEIVED`; on each SMS, emits `onSMSReceived` (JSON) to JS over the bridge. |
| `android/.../SmsListenerPackage.java` | Registers the module with React Native. |
| `android/.../MainApplication.kt` | Adds `SmsListenerPackage()` to the RN packages list. |
| `android/app/src/main/AndroidManifest.xml` | Declares `RECEIVE_SMS` + `INTERNET` permissions. |

### Styling / build config
| File | What it does |
|---|---|
| `tailwind.config.js`, `global.css`, `nativewind-env.d.ts` | NativeWind (Tailwind for RN) setup — utility-class styling. |
| `metro.config.js` | Metro bundler config, wrapped with NativeWind. |
| `babel.config.js` | Babel presets + the `@` path alias used by gluestack imports. |
| `tsconfig.json` | TypeScript config + path aliases. |
| `components/ui/*` | gluestack-ui generated primitives (`Box`, `Button`, provider). Library code, not hand-written. |

---

## 4. Flow #1 — App startup & "am I logged in?"

```
Launch app
  → index.js registers <App/>
  → App.tsx renders Stack.Navigator, initial route = "Splash"
  → SplashScreen mounts:
        LoginService.isLoggedIn()  → GET /auth/v1/ping  (Bearer accessToken)
             ├─ body looks like a UUID  → token valid  → navigation.replace('Home')
             └─ else / error                            → navigation.replace('Login')
```

Key detail: the **access token is stored in `AsyncStorage`** (on-device
key/value storage) at login/signup time, so a returning user stays logged in
across app restarts.

---

## 5. Flow #2 — Sign up / Log in (getting a token)

**Sign up** (`SignUp.tsx`):
```
User fills form → POST /auth/v1/signup  { first_name, last_name, email, username, password }
   → auth-service validates (e.g. password 10–15 chars, letters+numbers)
   → 200 OK returns { accessToken (JWT), token (refresh UUID), userId }
   → app saves both tokens in AsyncStorage → navigate('Home')
   → 400 returns { errors: [...] } → each message mapped under the right input field
```

**Log in** (`Login.tsx`) is the same shape against `/auth/v1/login`.

**Token model (important):**
- `accessToken` — a short-lived **JWT**. Sent as `Authorization: Bearer <jwt>` on
  every protected call. The backend can verify it **statelessly** (signature).
- `token` (refresh) — a longer-lived **UUID** stored server-side. When the access
  token expires, `Login.tsx → refreshToken()` POSTs it to `/auth/v1/refreshToken`
  to get a fresh access token **without** re-entering credentials.

---

## 6. Flow #3 — The AI pipeline: SMS → expense (the crown jewel)

This is the feature to lead with in an interview.

```
1. A bank SMS arrives on the phone
        │
2. Android fires system broadcast "SMS_RECEIVED"
        │
3. SmsListenerModule.java (native) catches it, reads the text,
   and emits event "onSMSReceived" with a JSON string  ──► over the RN bridge
        │
4. App.tsx  DeviceEventEmitter.addListener('onSMSReceived', ...)
   parses { messageBody } and calls sendMessageToAPI(messageBody)
        │
5. POST http://10.0.2.2:8000/v1/ds/message   { message }   (Bearer accessToken)
        │
6. KONG matches path /v1/ds → runs custom-auth plugin:
        - calls auth-service /auth/v1/ping with the token
        - if 200, injects header  user-id: <uuid>  and forwards to ds-service
        │
7. ds-service (MessageController → MessageService):
        - LLMService sends the SMS text to the Mistral LLM
        - LLM returns structured { amount, merchant, currency }
        - ExpenseProducer publishes an "expense" event to KAFKA
        │
8. expense-service consumes the Kafka event and persists the expense in MySQL
        │
9. Later, Spends.tsx GET /expense/v1/getExpense → the new expense appears in the UI
```

**Why Kafka here?** It decouples the AI parsing (ds-service) from persistence
(expense-service). ds-service doesn't need to know how/where expenses are stored;
it just publishes an event. This makes the system resilient (if expense-service
is briefly down, the event waits in Kafka) and independently scalable.

---

## 7. Flow #4 — Viewing expenses (Home screen)

```
Login/Splash → Home.tsx
   ├─ Header.tsx (logo, title, avatar→profile modal)
   └─ Spends.tsx
        useEffect → fetchExpenses()
           GET /expense/v1/getExpense  (Bearer accessToken)
             → Kong custom-auth validates token, injects user-id header
             → expense-service returns THIS user's expenses (scoped by user-id)
           → transform rows (snake_case created_at → Date, add key)
           → render <Expense/> per row
        UI states: Loading… / Error: … / list of expenses
```

---

## 8. Flow #5 — Profile & logout

```
Header avatar tap → Modal opens → Profile.tsx
   useEffect → UserService.getCurrentUser() → GET /user/v1/getUser → show name/email
   Logout button:
       AsyncStorage.removeItem('accessToken')
       navigation.reset → Login   (back button can't return to Home)
```

---

## 9. How a single protected request really flows (end-to-end trace)

Take `GET /expense/v1/getExpense`:

1. **Frontend** (`Spends.tsx`) reads `accessToken` from AsyncStorage and calls
   `fetch(SERVER_BASE_URL + '/expense/v1/getExpense', { headers: { Authorization: 'Bearer <jwt>' }})`.
2. Request leaves the emulator, hits the host at `10.0.2.2:8000` = **Kong**.
3. Kong matches the route `/expense/v1` → service `expense-service`, but first runs
   the **`custom-auth` Lua plugin** (`custom-plugins/custom-auth/handler.lua`):
   - It calls `auth-service` `GET /auth/v1/ping` forwarding the same `Authorization` header.
   - auth-service verifies the JWT and returns the caller's **user_id** (a UUID) in the body.
   - Non-200 → Kong short-circuits with `401 Unauthorized`.
   - 200 → Kong **injects `user-id: <uuid>`** as a request header and forwards downstream.
4. **expense-service** receives the request **with a trusted `user-id` header**
   (it doesn't re-verify the JWT — the gateway already did), queries MySQL for
   that user's expenses, and returns JSON.
5. Response flows back through Kong to the app; `Spends.tsx` maps it into
   `ExpenseDto[]` and renders.

This is the key security idea: **authentication is centralized at the gateway**;
downstream services trust the `user-id` header Kong injects.

---

## 10. Tech choices & the "why" (anticipated interview questions)

**Q: Why React Native?**
One TypeScript/React codebase targets Android (and iOS). We also needed **native
Android SMS access**, and RN's native-module bridge let us write a small Java
module (`SmsListenerModule`) and call it from JS — best of both worlds.

**Q: Why `10.0.2.2` instead of `localhost`?**
The app runs inside the Android emulator, a separate VM. Inside it, `localhost`
is the emulator itself. Android exposes the **host machine** at `10.0.2.2`, which
is where Kong (port 8000) listens. On a real phone you'd use the PC's LAN IP.

**Q: Why an API gateway (Kong)?**
Single entry point for the client, and a single choke point to enforce auth via
the custom Lua plugin. Services stay simple and don't each re-implement token
validation. Kong also gives routing, logging, and future rate-limiting for free.

**Q: Why JWT + a separate refresh token?**
The JWT is **stateless** — any service (or the gateway) can verify it by
signature without a DB lookup, which scales well. It's short-lived to limit blast
radius if stolen. The refresh token (server-side UUID) lets us mint new access
tokens without asking the user to log in again.

**Q: Why Kafka between ds-service and expense-service?**
To **decouple** AI parsing from persistence. ds-service just publishes an
"expense" event; expense-service consumes and stores it. Async + durable +
independently scalable, and one service being slow/down doesn't block the other.

**Q: Why AsyncStorage?**
It's the standard persistent key/value store on device — perfect for keeping the
JWT so the session survives app restarts. (Note: for production, secure storage /
Keychain would be preferable for tokens.)

**Q: Why React Navigation native-stack?**
`native-stack` uses real native screen containers (via `react-native-screens`),
giving native transition performance and correct back-button/gesture behavior.

**Q: How does the app know it's still logged in?**
`LoginService.isLoggedIn()` pings `/auth/v1/ping`; the auth service echoes the
user's UUID when the token is valid, so a UUID-shaped body == valid session.

**Q: Where does styling come from?**
Two approaches coexist: (1) `StyleSheet.create` + the `theme.ts` tokens, and
(2) NativeWind (Tailwind classes) with gluestack-ui primitives. Good to mention
this is a slight inconsistency worth unifying.

---

## 11. Known rough edges (good to acknowledge proactively)

- `userService.ts` hardcodes the base URL instead of importing `SERVER_BASE_URL`.
- `SignUp.tsx` has a typo (`errors.passwDoeord`) so the password error never shows.
- `Profile.tsx` logout removes only `accessToken`, not `refreshToken`.
- Backend `depends_on` doesn't wait for MySQL to be *ready*, so on a cold
  `docker compose up` the Spring services can crash on first boot and need a
  restart (see the run instructions).

---

## 12. Running it locally (what actually works on this machine)

**Backend** (from `expense-tracker-app-main/expense-tracker-app-main`, needs a `.env`
with MySQL creds + `SPRING_AI_MISTRALAI_API_KEY`):
```bash
docker compose up -d --build
```
If auth/user/expense containers show `Exited (1)` (MySQL race on first boot), just
restart them once MySQL is healthy:
```bash
docker start auth-service user-service expense-service
```

**Frontend** (from `expense-tracker-rn-main/expense-tracker-rn-main`):
```bash
# 1. Start the JS bundler
npx react-native start

# 2. Boot an emulator, then build + install the app
npx react-native run-android
```
The app calls the backend at `http://10.0.2.2:8000` (Kong) automatically.

**Testing the SMS feature on an emulator:** you can't receive a real SMS, so use
the emulator's Extended Controls → Phone → send an SMS, or `adb emu sms send`,
to trigger the `SMS_RECEIVED` broadcast that drives the pipeline.
