# Web Novel System

## 0. Yêu cầu

Cần Node.js 22.13+ (kèm npm) và Docker có Compose. Chạy các lệnh dưới đây từ thư mục gốc của repo.

## 1. Cài đặt

Thư mục gốc, `backend/` và `frontend/` có bộ dependencies riêng. Cài cả ba từ thư mục gốc.

```powershell
npm ci
npm --prefix backend ci
npm --prefix frontend ci
```

## 2. Cấu hình

Nếu chưa có `backend/.env`, sao chép `backend/.env.example` thành `backend/.env`, rồi điền các giá trị sau.

- **PostgreSQL**. Đặt `POSTGRES_PASSWORD` và dùng cùng mật khẩu trong `DATABASE_URL`.
- **Khóa đăng nhập**. Đặt `JWT_SIGNING_KEY` thành chuỗi ngẫu nhiên ít nhất 32 ký tự.
- **Đăng nhập bằng Google**. Tạo OAuth client loại **Web application** trong Google Cloud, đăng ký redirect URI `http://127.0.0.1:3001/api/v1/auth/google/callback`, rồi điền Client ID vào `GOOGLE_CLIENT_ID` và Client Secret vào `GOOGLE_CLIENT_SECRET`.

Frontend tự dùng địa chỉ mặc định của backend và OpenCode.

```powershell
docker compose --env-file backend/.env -f backend/compose.yaml up -d --wait
Push-Location backend
node --env-file=.env node_modules/prisma/build/index.js generate
node --env-file=.env --import tsx scripts/migrate.ts
node --env-file=.env --import tsx prisma/seed.ts --taxonomy-only
Pop-Location
```

## 3. Khởi động

### Cách 1. npm (dev mode)

```powershell
npm run dev
```

Lệnh tự build image và chờ OpenCode (cổng 4096) sẵn sàng rồi chạy backend (4000) và frontend (3001). Mở `http://127.0.0.1:3001`. Nhấn `Ctrl+C` để dừng web cùng các container PostgreSQL và OpenCode (vẫn giữ nguyên dữ liệu/volume).

### Cách 2. Docker

#### 1. Build các images

```powershell
docker compose build; docker compose pull --ignore-buildable; docker compose -f infra/opencode/compose.yaml build
```
Lệnh này sẽ tạo 5 Docker images: `web-novel-system-backend:latest`, `web-novel-system-frontend:latest`, `postgres:17`, `alpine:3.20`, `novel-ai-engine-opencode:2.2.6`

#### 2. Rebuild các images (sau khi cập nhật code)

**Chỉ sửa backend**

```powershell
docker compose --env-file backend/.env up -d --build backend
```

**Chỉ sửa frontend**

```powershell
docker compose --env-file backend/.env up -d --build frontend
```

**Sửa cả**

```powershell
docker compose --env-file backend/.env up -d --build
```

#### 3. Khởi tạo các containers

**Khởi tạo stack web chính**

```powershell
docker compose --env-file backend/.env up -d --no-build
```

Khi chạy lệnh này, volume `novelverse_data` rỗng sẽ được tạo ra trước các containers

**Khởi tạo OpenCode AI engine**

```powershell
docker compose -p novel-ai-engine -f infra/opencode/compose.yaml up -d --no-build --pull never
```

#### 4. Khởi tạo dữ liệu cho volume

**seed data**

```powershell
npx --prefix backend tsx --env-file=backend/.env backend/scripts/seed-dev.ts
```

**Kéo dữ liệu sẵn có trên Docker Hub về**

```powershell
docker pull minhdz163/novelverse-data:latest
$env:DATA_IMAGE="minhdz163/novelverse-data:latest"
docker compose --env-file backend/.env up -d
```

Chạy lệnh này khi chưa seed data

```powershell
docker compose --env-file backend/.env stop
docker compose --env-file backend/.env rm -f
docker volume rm novelverse_data
$env:DATA_IMAGE="minhdz163/novelverse-data:latest"
docker compose --env-file backend/.env up -d
```

Chạy lệnh này khi đã seed data, sau khi chạy xong cần khởi động lại các containers

## 4. Chạy test driver

**Backend (Node.js test runner)**

```powershell
npm --prefix backend test
npm --prefix backend run test:contracts
```

Để chạy test tích hợp, đặt `POSTGRES_TEST_PASSWORD` trong `backend/.env` và dùng cùng mật khẩu trong `TEST_DATABASE_URL`, trỏ đến database riêng `novelverse_test` ở cổng 5433.

```powershell
docker compose -p novelverse-test --env-file backend/.env -f backend/compose.test.yaml up -d --wait
Push-Location backend
node --env-file=.env --import tsx scripts/migrate-test.ts
node --env-file=.env --import tsx scripts/test-integration.ts
Pop-Location
```

**Trình duyệt (Playwright)**. Cài Google Chrome, giữ `npm run dev` đang chạy và mở terminal khác.

```powershell
npm --prefix frontend test -- '\.spec\.ts$'
```











    