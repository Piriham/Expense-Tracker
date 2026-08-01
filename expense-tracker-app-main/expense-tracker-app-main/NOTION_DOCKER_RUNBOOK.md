# Expense Tracker — Dockerizing & Running Auth + User Services (with Kong)

> End-to-end guide to building the Auth Service and User Service from source, running the full stack (MySQL, Kafka, Zookeeper, Kong API Gateway) in Docker, and verifying it with Postman. Includes every command, *why* it's run, and the real problems we hit and fixed.

---

## 1. What we're building

A microservices stack where:

- **Auth Service** handles signup / login / JWT tokens.
- On signup, Auth **publishes the new user to Kafka**.
- **User Service** **consumes** that Kafka event and stores the user.
- **Kong** sits in front as an **API Gateway**, routing external calls to the right service and enforcing auth on protected routes.
- **MySQL** is the shared database (separate `authservice` and `userservice` schemas).

```
Client ──▶ Kong (8000) ──▶ Auth Service (9898) ──▶ MySQL (authservice)
                      │                  │
                      │                  └──▶ Kafka ──▶ User Service (9810) ──▶ MySQL (userservice)
                      └──▶ User Service (9810)
```

---

## 2. Services & ports

| Service | Container | Host port | Internal port | Notes |
|---------|-----------|-----------|---------------|-------|
| Auth Service | `auth-service` | **9898** | 9898 | Built from `./AuthService` |
| User Service | `user-service` | **9810** | 9810 | Built from `./Userservice` |
| MySQL | `mysql-8.3.0` | **3307** | 3306 | Host port remapped to avoid a local MySQL on 3306 |
| Kafka | `…-kafka-1` | 9092 | 9092 | |
| Zookeeper | `…-zookeeper-1` | 2181 | 2181 | |
| Kong (proxy) | `…-kong-service-1` | **8000** | 8000 | API gateway entrypoint |
| Kong (admin) | `…-kong-service-1` | **7990** | 8001 | Admin API (localhost only) |

---

## 3. Key files

| File | Purpose |
|------|---------|
| `docker-compose.yml` | Main stack definition (all services) |
| `docker-compose.override.yml` | Local overrides — builds auth/user from source, exposes ports, DB creds |
| `.env` | MySQL credentials |
| `config/kong.yml` | Kong declarative routes + `custom-auth` plugin config |
| `custom-plugins/custom-auth/` | Kong custom auth plugin (`handler.lua`, `schema.lua`) |
| `AuthService/Dockerfile`, `Userservice/Dockerfile` | Single-stage images that copy the built JAR |

---

## 4. Prerequisites

- **Docker Desktop** running.
- **Disk space:** the full stack needs **~10 GB free** on the drive that holds Docker's data (`C:` by default). MySQL/Kafka/Zookeeper images alone are several GB.
- **Java:** none required on the host to *run* — but to *build the JARs* the project targets **Java 21**. Gradle's toolchain auto-downloads JDK 21 even if your system default is older (we had Java 18; it still worked).

---

## 5. One-time setup we applied (and why)

These were real fixes made while getting the stack to run. They're already in the repo — listed here so the doc is reproducible.

### 5.1 MySQL host-port conflict → remap to 3307
**Why:** A local MySQL was already using host port `3306`, so the container couldn't bind it (`bind: Only one usage of each socket address`).
**Fix (`docker-compose.yml`):**
```yaml
mysql:
  ports:
    - "3307:3306"   # host 3307 → container 3306 (internal stays 3306, services unaffected)
```

### 5.2 User-service DB auto-create
**Why:** Auth's JDBC URL has `createDatabaseIfNotExist=true`; the user service's did not, so its schema wasn't created.
**Fix (`docker-compose.override.yml`):** override `SPRING_DATASOURCE_URL` with `…/userservice?…&createDatabaseIfNotExist=true` and use the MySQL `root` user (which has CREATE DATABASE rights).

### 5.3 Disk pressure (the big one)
**Why:** Docker's data lives in `C:\Users\<you>\AppData\Local\Docker\wsl\disk\docker_data.vhdx`. When `C:` filled, Docker's filesystem went **read-only** mid-run (`commit failed: read-only file system`).
**Fix:** freed space on `C:`. In our case the culprit was a runaway **OneDrive logs** folder (`AppData\Local\Microsoft\OneDrive\logs`, ~38 GB of junk) — safe to delete.

---

## 6. Build & run — full command sequence

> Run everything from the project root in **PowerShell**:
> ```powershell
> cd "D:\Java\expense-tracker-app-main\expense-tracker-app-main"
> ```

### Step 1 — Build the JARs
*Why:* the Dockerfiles are single-stage and **copy** a pre-built JAR (`app/build/libs/app.jar`); they don't compile. Gradle uses the Java 21 toolchain automatically.
```powershell
cd .\AuthService  ; .\gradlew.bat :app:bootJar ; cd ..
cd .\Userservice  ; .\gradlew.bat :app:bootJar ; cd ..
```
Expect `BUILD SUCCESSFUL`. Output JARs:
- `AuthService\app\build\libs\app.jar`
- `Userservice\app\build\libs\app.jar`

### Step 2 — Build the Docker images
*Why:* packages your JARs onto the `amazoncorretto:21` base. Fast (just a COPY).
```powershell
docker compose build authservice userservice
```
Produces `expensetracker/auth-service:local` and `expensetracker/user-service:local`.

### Step 3 — Start infrastructure first
*Why:* MySQL takes ~30 s to initialize on first run. Starting it before the apps avoids the startup race.
```powershell
docker compose up -d mysql kafka zookeeper
```

### Step 4 — Start the apps + gateway
```powershell
docker compose up -d authservice userservice kong-service
```

### Step 5 — Verify
```powershell
docker compose ps
```
All containers should read `Up`. Kong shows `Up (healthy)`.

> **If `authservice`/`userservice` show `Exited`** — they started before MySQL was ready (`Connection refused`). Just re-run Step 4; they connect once MySQL is up.

---

## 7. Verify with Postman (the end-to-end test)

The Auth Service secures everything **except** `signup`, `login`, `refreshToken`. So `/health` and `/auth/v1/ping` return **401 without a token — that's expected.**

### 7.1 Signup  ⚠️ snake_case JSON
- **POST** `http://localhost:9898/auth/v1/signup`
- Header: `Content-Type: application/json`
- Body → raw → JSON:
```json
{
  "username": "lovepreet",
  "password": "Password@123",
  "first_name": "Lovepreet",
  "last_name": "Singh",
  "email": "love@example.com"
}
```
> The DTO uses `@JsonNaming(SnakeCaseStrategy)` — keys **must** be `first_name` / `last_name`, not camelCase, or you get `400 "Name cannot be null"`.
> Validation rules: username 4–20 chars; password 10–15 chars with letters **and** digits; valid email.

Response (200) includes `accessToken`, `token` (refresh), and **`userId`** — note the `userId`.

### 7.2 Login → get token
- **POST** `http://localhost:9898/auth/v1/login`
- Body:
```json
{ "username": "lovepreet", "password": "Password@123" }
```
- Returns `accessToken` (JWT). *(Note: login's `userId` field is `null` — get the id from ping below.)*

### 7.3 Ping (protected) → returns your userId
- **GET** `http://localhost:9898/auth/v1/ping`
- **Authorization** tab → **Bearer Token** → paste the **`accessToken`** (the long `eyJ…` string, **not** the refresh `token`).
- **200**, body = your `userId` (UUID). Proves the JWT works.

### 7.4 getUser (proves the Kafka pipeline)
- **GET** `http://localhost:9810/user/v1/getUser`
- **Headers** → `user-id` = the UUID from ping (or from the signup response).
- **200** with the user → confirms **signup → Kafka → user-service** end-to-end:
```json
{
  "user_id": "4da5223c-bbd3-45aa-8bde-4c3ca75e812e",
  "first_name": "Lovepreet",
  "last_name": "Singh",
  "email": "love@example.com"
}
```

### 7.5 createUpdate  ⚠️ form-encoded, not JSON
- **POST** `http://localhost:9810/user/v1/createUpdate`
- Body → **`x-www-form-urlencoded`**, keys: `username`, `password`, `firstName`, `lastName`, `email`
> The controller has no `@RequestBody`, so it binds form params, not JSON.

---

## 8. Access via browser

Browsers send a plain GET with no auth header, so most endpoints 401. Open-access URLs:

| URL | Shows |
|-----|-------|
| `http://localhost:9810/health` | User-service liveness (`true`) |
| `http://localhost:7990/` | Kong Admin API info (JSON) |
| `http://localhost:7990/status` | Kong status |
| `http://localhost:7990/services` | Services Kong routes to |
| `http://localhost:7990/routes` | Configured routes |

(Auth `/health`, `/auth/v1/ping`, and `/user/v1/getUser` need a token/header → use Postman.)

---

## 9. Through the Kong gateway

Kong proxies on port **8000** using the routes in `config/kong.yml`:

| Route (via `http://localhost:8000`) | → Service | Protected? |
|-------------------------------------|-----------|------------|
| `/auth/v1/...` | auth-service | open (auth handles its own security) |
| `/user/v1/...` | user-service | `custom-auth` plugin → validates against `authservice:9898/auth/v1/ping` |
| `/expense/v1/...` | expense-service | `custom-auth` (service not started here) |
| `/v1/ds` | ds-service | `custom-auth` (service not started here) |

Example: `GET http://localhost:8000/auth/v1/ping` with `Authorization: Bearer <token>` → 200.

---

## 10. Troubleshooting (real issues we hit)

| Symptom | Cause | Fix |
|---------|-------|-----|
| `bind: Only one usage of each socket address … 3306` | Local MySQL on host 3306 | Remap to `3307:3306` (§5.1) |
| `commit failed: read-only file system` | `C:` full → Docker storage read-only | Free ~10 GB on `C:`, restart Docker |
| Services `Exited (1)`, `Connection refused` to MySQL | App started before MySQL ready | Re-run `docker compose up -d authservice userservice` |
| Build error `"/app/build/libs/app.jar": not found` | `.dockerignore` excluded `app/build/` | Don't ignore the build output |
| Signup `400 "Name cannot be null"` | camelCase JSON keys | Use snake_case (`first_name`, `last_name`) |
| `401 Unauthorized` on `/health` or `/ping` | Spring Security protects them | Send `Authorization: Bearer <accessToken>` |
| Plugin resolve fails during in-Docker Gradle build | Container DNS issue | Build JARs on host instead (current approach) |

---

## 11. Everyday commands

```powershell
# Status & logs
docker compose ps
docker compose logs -f authservice          # follow logs (Ctrl+C to stop)
docker compose logs --tail=50 userservice

# Rebuild one service after a code change
cd .\AuthService ; .\gradlew.bat :app:bootJar ; cd ..
docker compose build authservice
docker compose up -d authservice

# Stop / tear down
docker compose stop                          # stop, keep containers
docker compose down                          # remove containers (keeps MySQL volume)
docker compose down -v                        # also delete MySQL data (fresh DB)
```

---

## 12. Quick reference card

| Action | Endpoint | Method | Auth |
|--------|----------|--------|------|
| Sign up | `:9898/auth/v1/signup` | POST | none (snake_case JSON) |
| Log in | `:9898/auth/v1/login` | POST | none |
| Refresh token | `:9898/auth/v1/refreshToken` | POST | none |
| Ping / get my id | `:9898/auth/v1/ping` | GET | Bearer JWT |
| Get user | `:9810/user/v1/getUser` | GET | `user-id` header |
| Create/update user | `:9810/user/v1/createUpdate` | POST | form-encoded |
| Kong proxy | `:8000/...` | — | per route |
| Kong admin | `:7990/` | GET | none |
