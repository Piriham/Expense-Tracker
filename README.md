# Expense Tracker

An AI-powered expense tracker that **captures your spending automatically from incoming SMS**. Instead of typing every transaction in by hand, the app listens for bank/payment SMS alerts on your Android device, sends them to a backend microservice, and an LLM (Mistral) extracts the amount, merchant, and currency and turns each one into an expense.

This repository contains both halves of the project:

- **`expense-tracker-app-main/`** — the backend: a set of Spring Boot microservices behind a Kong API gateway.
- **`expense-tracker-rn-main/`** — the frontend: a React Native (TypeScript) mobile app.

---

## Features

- 📩 **Automatic SMS → expense capture** — the headline feature. Incoming SMS are parsed by an LLM and stored as expenses, no manual entry needed.
- 🔐 **JWT authentication** — sign up / log in, with tokens persisted on-device and verified at the gateway.
- 🧾 **Manual expense management** — add, view, and review spends.
- 🧱 **Microservice backend** — auth, users, expenses, and the data-science/LLM service, each independently deployable.
- 🚪 **API gateway** — Kong fronts every service with a custom auth plugin, so services never trust unauthenticated traffic.

---

## Architecture

```mermaid
flowchart LR
    App[React Native App]
    subgraph Gateway
      Kong[Kong API Gateway<br/>:8000 / :8443]
    end
    Auth[auth-service<br/>:9898]
    User[user-service]
    Expense[expense-service]
    DS[ds-service<br/>Mistral LLM]
    DB[(MySQL 8.3<br/>:3307)]
    Kafka[(Kafka + Zookeeper)]

    App -->|SMS text + JWT| Kong
    Kong --> Auth
    Kong --> User
    Kong --> Expense
    Kong --> DS
    Auth --- DB
    User --- DB
    Expense --- DB
    DS -->|parsed expense| Expense
    Expense -. events .- Kafka
```

**Flow of the SMS feature:** a native Android module listens for incoming SMS and emits them to JavaScript via `DeviceEventEmitter`. The app forwards the SMS body (with the user's JWT) to the gateway route `/v1/ds/message`, which reaches `ds-service`. That service calls the Mistral LLM to extract structured expense data, then persists it — so a bank debit alert becomes an expense on its own.

---

## Tech stack

| Layer | Technologies |
|-------|-------------|
| **Mobile** | React Native, TypeScript, React Navigation (native-stack), gluestack-ui, NativeWind/Tailwind, AsyncStorage |
| **Backend** | Java, Spring Boot, Spring Security (JWT), Spring AI (Mistral) |
| **Gateway** | Kong + a custom Lua auth plugin |
| **Data** | MySQL 8.3, Kafka + Zookeeper |
| **Infra** | Docker / Docker Compose |

---

## Repository layout

```
expense-tracker-app-main/          # Backend
└─ expense-tracker-app-main/
   ├─ AuthService/                 # Authentication + JWT issuing
   ├─ Userservice/                 # User profiles
   ├─ Expense-service/             # Expense CRUD
   ├─ Datascience-service/         # SMS parsing via Mistral LLM
   ├─ config/kong.yml              # Gateway routes
   ├─ custom-plugins/              # Custom Kong auth plugin (Lua)
   └─ docker-compose.yml           # Full stack orchestration

expense-tracker-rn-main/           # Frontend
└─ expense-tracker-rn-main/
   ├─ App.tsx                      # Root component / navigation shell
   ├─ src/app/                     # Pages, components, API clients, DTOs
   └─ android/ · ios/              # Native projects
```

---

## Getting started

### Prerequisites

- Docker & Docker Compose
- Node.js 18+ and the React Native CLI environment (Android SDK / Android Studio; Xcode for iOS)
- A [Mistral AI](https://mistral.ai/) API key for the SMS-parsing feature

### 1. Run the backend

The compose file expects a couple of environment variables. Create a `.env` next to `docker-compose.yml`:

```env
MYSQL_PASSWORD=your_local_db_password
SPRING_AI_MISTRALAI_API_KEY=your_mistral_api_key
```

Then bring the stack up:

```bash
cd expense-tracker-app-main/expense-tracker-app-main
docker compose up -d
```

This starts MySQL, Kafka/Zookeeper, the four Spring services, and the Kong gateway. The gateway is exposed on **http://localhost:8000** (and TLS on 8443).

### 2. Run the mobile app

```bash
cd expense-tracker-rn-main/expense-tracker-rn-main
npm install
npm start          # start the Metro bundler
npm run android    # build & launch on an emulator/device (or: npm run ios)
```

> On the Android emulator, the app reaches the gateway via `http://10.0.2.2:8000` (the emulator's alias for the host machine's `localhost`).

---

## Configuration notes

- **No secrets are committed.** Database passwords and the Mistral API key are read from environment variables (`MYSQL_PASSWORD`, `SPRING_AI_MISTRALAI_API_KEY`); the only literals in the repo are throwaway local-dev defaults.
- The SMS-capture feature requires the Android `RECEIVE_SMS` runtime permission, which the app requests on first launch. It is Android-only.

---

## License

No license file is currently included. If you intend others to use this code, consider adding one.
