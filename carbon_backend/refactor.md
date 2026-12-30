# Refactor: Routing Engine chuyển vào `carbon_backend`

Tài liệu cho frontend (Flutter, React): những gì thay đổi ở phía backend khi routing engine được gộp vào
`carbon_backend`, và cách gọi API tìm đường từ app.

## 1. Tóm tắt

- Routing engine không còn là một server riêng (cổng 8100). Nó chạy **trong backend chính**, cùng cổng
  **8000**, cùng base URL với các API hiện có.
- Mọi endpoint tìm đường có thêm tiền tố **`/routing`**.
- **Request và response không đổi**: cùng tên trường, cùng kiểu dữ liệu.
- Các API cũ (`/auth`, `/homepage`, `/wallet`, `/vouchers`, `/trips`) **không đổi**.
- Hiện chưa có màn hình nào trong Flutter hay React gọi routing API, nên không có code frontend nào bị hỏng.

## 2. Trước và sau

| | Trước | Sau |
|---|---|---|
| Vị trí code | `D:\Thesis\routing_engine\engine\` (project riêng) | `carbon_backend/routing/` |
| Server | chạy riêng: `uvicorn engine.api:app --port 8100` | chạy cùng backend: `uvicorn main:app --port 8000` |
| Base URL | `http://127.0.0.1:8100` | giống các API khác: `getBaseUrl()` (Flutter), `http://127.0.0.1:8000` |
| Tiền tố đường dẫn | không có (`/routes`) | `/routing` (`/routing/routes`) |
| Môi trường Python | venv riêng | venv của backend (thêm `numpy`, `scipy`, `shapely`) |
| Swagger | `:8100/docs` | `:8000/docs`, nhóm **routing** |
| Khởi động | nạp đồ thị ~2 s | backend nạp đồ thị ~2 s lúc khởi động, trước request đầu tiên |

```text
Trước                                   Sau
D:\Thesis\                              carbon_backend/
├── routing_engine/   (:8100)           ├── main.py              # include_router(routing_router)
│   └── engine/api.py                   ├── routing_routes.py    # MỚI: các endpoint /routing/...
└── carbon_tracking/.../carbon_backend  ├── auth_routes.py, trip_routes.py, ...   (không đổi)
    └── main.py       (:8000)           └── routing/             # code engine, dữ liệu, bản đồ thử
```

## 3. Đổi đường dẫn endpoint

| Trước (`:8100`) | Sau (`:8000`) | Ghi chú |
|---|---|---|
| `POST /routes` | `POST /routing/routes` | tìm đường, body không đổi |
| `GET /meta` | `GET /routing/meta` | danh sách phương tiện, khung giờ, thuật toán |
| `GET /lez` | `GET /routing/lez` | GeoJSON ranh vùng Q1, Q3, Thủ Thiêm |
| `GET /health` | `GET /routing/health` | `{"status": "ok", "graph_load_seconds": 1.9}` |
| `GET /` | `GET /routing/map` | trang bản đồ thử (chỉ để dev/demo, không có trong Swagger) |

Link chia sẻ của bản đồ thử đổi từ `:8100/?o=...&d=...` sang `:8000/routing/map?o=...&d=...`.

## 4. `POST /routing/routes`

### Request

```json
{
  "origin": {"lat": 10.7725, "lon": 106.6980},
  "destination": {"lat": 10.7700, "lon": 106.7200},
  "vehicle": "motorcycle_petrol",
  "depart_at": "17:30",
  "algorithm": "pareto",
  "k": 3
}
```

| Trường | Bắt buộc | Giá trị | Mặc định |
|---|---|---|---|
| `origin`, `destination` | có | `{lat, lon}` (độ thập phân) | |
| `vehicle` | không | `motorcycle_petrol`, `motorcycle_electric`, `car_petrol`, `bicycle`, `foot` | `motorcycle_petrol` |
| `depart_at` | không | `"HH:MM"` giờ địa phương. 07:00–09:00 và 16:30–19:00 dùng trọng số cao điểm, giờ khác dùng thấp điểm | `"10:30"` (thấp điểm) |
| `slot` | không | `offpeak` hoặc `peak`, ghi đè `depart_at` | |
| `algorithm` | không | `pareto`, `fastest`, `greenest`, `shortest`, `yen`, `csp` | `pareto` |
| `k` | không | 1–10, số tuyến tối đa cho `pareto` / `yen` | `3` |
| `max_extra_time` | không | 0–2, chỉ cho `csp`: được chậm hơn tuyến nhanh nhất bao nhiêu (0.2 = +20 %) | `0.2` |

App chỉ cần dùng `algorithm: "pareto"`. Các thuật toán còn lại phục vụ thí nghiệm của luận văn.

### Response 200 (rút gọn từ kết quả thật)

```json
{
  "vehicle": "motorcycle_petrol",
  "slot": "peak",
  "algorithm": "pareto",
  "origin":      {"node": 411926070,  "lat": 10.7721929, "lon": 106.6975561, "snap_m": 59.4},
  "destination": {"node": 3700940841, "lat": 10.7693693, "lon": 106.7208648, "snap_m": 117.8},
  "google_maps_url": "https://www.google.com/maps/dir/?api=1&origin=10.772193,106.697556&destination=10.769369,106.720865&travelmode=two-wheeler",
  "info": {"pareto_size": 1, "labels_expanded": 49, "compute_ms": 71.2},
  "routes": [
    {
      "label": "pareto_1",
      "time_min": 14.87,
      "co2_g": 337.6,
      "distance_km": 4.185,
      "extra_time_min": 0.0,
      "co2_saving_pct": 0.0,
      "shared_with_fastest_pct": 100.0,
      "via": ["Ký Con", "Hầm Sông Sài Gòn", "Mai Chí Thọ"],
      "geometry": {"type": "LineString", "coordinates": [[106.6975561, 10.7721929], [106.6978156, 10.7717717]]}
    }
  ]
}
```

| Trường | Ý nghĩa |
|---|---|
| `origin`, `destination` | điểm đã **gắn vào giao lộ gần nhất**. Đây là nơi tuyến thực sự bắt đầu và kết thúc; `snap_m` là số mét bị dời so với điểm gửi lên |
| `routes[]` | các tuyến, xếp theo thời gian tăng dần. Tuyến trùng nhau đã bị loại |
| `label` | `pareto_1..k`, `fastest`, `greenest`, `shortest`, `yen_1..k`, `csp` |
| `time_min`, `co2_g`, `distance_km` | phút, gam CO₂, km của tuyến |
| `extra_time_min`, `co2_saving_pct` | so với tuyến nhanh nhất: số phút đi thêm, % CO₂ giảm được |
| `shared_with_fastest_pct` | % chiều dài trùng với tuyến nhanh nhất |
| `via` | tối đa 3 tên đường chính, theo thứ tự đi qua |
| `geometry` | GeoJSON LineString để vẽ polyline |
| `info` | thông tin kỹ thuật (thời gian tính, kích thước mặt Pareto, …). App không cần dùng |
| `google_maps_url` | mở cùng 2 điểm trên Google Maps (để so sánh) |

### Lỗi

| Mã | Khi nào | Body |
|---|---|---|
| 400 | điểm cách đường gần nhất > 300 m (ngoài vùng LEZ + 1 km), điểm đi và điểm đến trùng giao lộ, `vehicle` sai | `{"detail": "point (10.900000, 106.698000) is 10140 m from the nearest road usable by motorcycle; the graph only covers the LEZ + 1 km buffer"}` |
| 422 | sai kiểu hoặc giá trị (`algorithm` lạ, `k` > 10, `depart_at` sai định dạng, …) | lỗi validation chuẩn của FastAPI |

## 5. Lưu ý khi tích hợp

1. **Thứ tự tọa độ trong `geometry` là `[lon, lat]`** (chuẩn GeoJSON). Flutter `LatLng` nhận `(lat, lon)`,
   nên phải đảo: `LatLng(c[1], c[0])`. Riêng `origin` / `destination` dùng trường `lat`, `lon` có tên rõ ràng.
2. **Tên phương tiện của app khác tên profile của routing.** Frontend cần ánh xạ (backend chưa làm):

   | App (`transport_modes`) | `vehicle` |
   |---|---|
   | Motorbike | `motorcycle_petrol` |
   | E-Motorbike | `motorcycle_electric` |
   | Car | `car_petrol` |
   | E-Car | `car_electric` |
   | Bicycle | `bicycle` |
   | Walking | `foot` |
   | Bus, E-Bus | chưa hỗ trợ: ẩn chức năng gợi ý tuyến |

3. **Pareto có thể chỉ trả về 1 tuyến.** Điều này nghĩa là tuyến nhanh nhất cũng là tuyến ít CO₂ nhất
   (khoảng 20–40 % số chuyến). Khi đó nên hiện "Tuyến nhanh nhất cũng là tuyến ít phát thải nhất", thay vì
   báo lỗi hay để trống.
4. **Đọc tuyến theo vị trí trong mảng:** `routes[0]` là nhanh nhất, phần tử cuối là xanh nhất, phần tử ở giữa
   (nếu có) là phương án cân bằng.
5. **Chỉ hoạt động trong vùng Q1, Q3, Thủ Thiêm** (cộng 1 km xung quanh). Ngoài vùng, API trả 400; app nên
   hiện thông báo thân thiện và có thể vẽ ranh vùng từ `GET /routing/lez`.
6. **`depart_at`** gửi giờ hiện tại của thiết bị dạng `HH:MM`. Không cần gửi ngày hay múi giờ.
7. **Độ trễ:** mỗi request mất khoảng 30–120 ms ở server. Không cần cache phía app.
8. **Không cần đăng nhập** cho các endpoint `/routing/*`. CORS vẫn mở như các API khác.
9. **Khi dev với `--reload`:** mỗi lần sửa file `.py` ở backend, server khởi động lại và nạp lại đồ thị mất
   khoảng 2 s. Request gửi trong lúc này sẽ lỗi kết nối.

## 6. Checklist cho frontend

- [ ] Dùng base URL hiện có (`getBaseUrl()` trong Flutter), không dùng cổng 8100.
- [ ] Gọi `POST /routing/routes` với `algorithm: "pareto"`, `k: 3`, `depart_at` là giờ hiện tại.
- [ ] Ánh xạ tên phương tiện của app sang `vehicle`.
- [ ] Đảo `[lon, lat]` thành `LatLng(lat, lon)` khi vẽ polyline.
- [ ] Xử lý trường hợp chỉ có 1 tuyến.
- [ ] Xử lý lỗi 400 (ngoài vùng) bằng thông báo, không hiện lỗi thô.
- [ ] Đặt marker điểm đi và điểm đến theo `origin` / `destination` trong response (điểm đã gắn vào giao lộ).

## 7. Chạy local

```powershell
cd carbon_backend
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt          # đã gồm numpy, scipy, shapely
uvicorn main:app --reload --host 127.0.0.1 --port 8000
```

- Swagger: http://127.0.0.1:8000/docs (nhóm **routing**)
- Bản đồ thử: http://127.0.0.1:8000/routing/map
- Chi tiết thuật toán và dữ liệu: `routing/README.md`
