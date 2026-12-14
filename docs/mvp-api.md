# Backend MVP theo sheet Trang tính3

Mọi API trừ `GET /legal` yêu cầu access token, theo envelope hiện tại `{ success, message, data }`.
Migration `027-mvp-health.sql` tự chạy khi backend khởi động; phải deploy cả migration và mã mới.

## Hồ sơ và Home

`PUT /users/profile` nhận thêm:

```json
{
  "blood_type": "UNKNOWN",
  "occupation": "Nhân viên văn phòng",
  "activity_habits": "Đi bộ buổi chiều",
  "medical_conditions": [],
  "hydration_restricted": false,
  "enabled_modules": ["water", "nutrition", "workout"],
  "bmr_formula": "MIFFLIN_ST_JEOR"
}
```

Công thức: `MIFFLIN_ST_JEOR`, `HARRIS_BENEDICT`, `ROZA_SHIZGAL`.
BMI, BMR, TDEE và calo mục tiêu là các chỉ số riêng. Thiếu thông tin trả null cho phần chưa tính được.
Nước chỉ cần cân nặng; mức vận động điều chỉnh hệ số ước tính. `hydration_restricted=true` tắt mục tiêu nước tự động.
Các phương trình năng lượng chỉ tính cho người trưởng thành có giới tính sinh học MALE/FEMALE trong dữ liệu.
Không suy ra bệnh lý từ nhóm máu. Lịch sử chỉ số được lưu bằng trigger khi hồ sơ thay đổi.

`PUT /users/settings` nhận thêm `show_water`, `show_calories`, `show_workout`,
`water_start_time` (mặc định `11:00`), `water_end_time` (mặc định `20:30`).
`water_interval_mins` từ 15 đến 1440. `meal_times` có các khóa `breakfast`, `lunch`, `dinner`, giá trị HH:mm.

| API | Công dụng |
| --- | --- |
| GET /wellness/onboarding | Module đã chọn, trường còn thiếu theo module, chỉ số tính được |
| GET /wellness/home?date=YYYY-MM-DD | Tiến độ, bữa ăn, bài tập, lịch nhắc và trạng thái widget |
| GET /wellness/measurements?from=YYYY-MM-DD&to=YYYY-MM-DD | Lịch sử chỉ số và thời điểm ghi nhận |
| GET /wellness/stats?from=YYYY-MM-DD&to=YYYY-MM-DD | Chuỗi ngày gồm cả ngày trống, cân nặng/BMI, calo, TDEE, nước |

Khoảng ngày mặc định là 7 ngày gần nhất, tối đa 366 ngày. Trước khi có snapshot lịch sử, chỉ số lịch sử có thể null;
không dựng dữ liệu cũ từ hồ sơ hiện tại. Snapshot đầu tiên của người dùng cũ được tạo ở thời điểm migration.

## Nước và streak

```http
POST /wellness/water
Content-Type: application/json

{"volume_ml":250,"beverage_type":"WATER","date":"2026-11-14"}
```

Các loại: WATER (1), SOUP (0.95), MILK (0.9), TEA (0.9), COFFEE (0.8), ALCOHOL (0).
Đây là **hệ số sản phẩm ước tính theo bản mô tả**, chưa phải chuẩn y khoa; response có `coefficient_is_estimate=true`.
`date` bỏ trống lấy ngày Việt Nam. Không ghi ngày tương lai.
`GET /wellness/water?date=...` liệt kê từng lần uống; `DELETE /wellness/water/:id` trừ lượng nước hiệu dụng của bản ghi.
Thêm/xóa dùng transaction và khóa theo người dùng để không mất lượng nước khi gửi đồng thời.
`GET /wellness/water/streak` trả `current_days`, `longest_days`, `today_done`.
Streak chỉ tính khi đạt mục tiêu ngày đó. Sang ngày mới không xóa dữ liệu cũ: đọc ngày chưa có log sẽ trả 0 ml.

API tracking cũ vẫn nhận tổng nước tuyệt đối; mobile nên dùng API water cho các nút +250 ml.
Không trộn thao tác ghi đè tổng nước cũ với giao diện quản lý từng lần uống.

## Calo và sửa bữa

`PATCH /nutrition/meals/:id` nhận `meal_type` và/hoặc toàn bộ `items`, cùng cấu trúc với POST meals.
Không đổi ngày của bữa. Khi truyền items, danh sách mới thay danh sách cũ.
Tổng calo được suy ra từ các bữa/bài tập bằng trigger và đồng bộ sang tracking.
`total_kcal_in/out` trong tracking là trường tương thích, giá trị client gửi không còn là nguồn dữ liệu.
Ghi cân nặng tracking ngày cũ được lưu lịch sử, không thay cân nặng hiện tại trong profile.
Streak tập tính khi có ít nhất một bài hoàn thành, không buộc xem hết media.

## Nhắc nhở và timezone

Ngày thống kê, reset nước và streak theo Asia/Ho_Chi_Minh.
Lịch tự động từ settings dùng giờ Việt Nam, kiểm tra tiến độ nước 25% trước 14h, 40% từ 14h, 75% từ 19h;
chỉ gửi tại mốc giãn cách trong khung giờ đã chọn. Đạt mục tiêu hoặc có hạn chế nước sẽ không gửi.
Lịch tự động có khóa chống gửi trùng giữa nhiều instance. Nếu đã tạo lịch WATER/MEAL thủ công,
lịch tự động cùng loại nhường cho lịch thủ công để tránh hai cơ chế gửi cùng lúc.
API `/reminders` nhận giờ và ngày trong tuần theo giờ Việt Nam (`Asia/Ho_Chi_Minh`). FE không chuyển giờ sang UTC.
Lịch WATER thủ công vẫn kiểm tra tiến độ/khung giờ Việt Nam trước khi gửi.

FCM và Expo token đều được hỗ trợ. Với FCM cấu hình `FIREBASE_SERVICE_ACCOUNT_JSON` chứa service account
có quyền gửi Firebase Cloud Messaging. Không đưa key này vào ứng dụng mobile hoặc commit.
Chưa kiểm chứng gửi push thật nếu chưa cấu hình credentials.

## Thực đơn dự phòng và pháp lý

`GET /wellness/menu-templates` trả các mức 1500/1800/2000 theo chế độ ăn.
`POST /ai/suggest-menu` và `/ai/suggest-plan` tự trả mẫu khi AI lỗi, có `source=STATIC_FALLBACK`, `requires_review=true`.
Macro/khẩu phần là ước tính demo. Với dị ứng chưa xác minh, trả danh sách món rỗng và lý do cần kiểm tra.

### Check-in món trong kế hoạch

### Kết thúc / mở lại bữa

### Điều chỉnh phần kế hoạch còn lại

`POST /nutrition/plans/:id/replan-preview`:

```json
{ "date": "2026-12-06", "from_meal_index": 1, "strategy": "MILD_ADJUSTMENT" }
```

- Chiến lược `KEEP_DAILY_TARGET`: phân bổ ngân sách kcal/ngày hiện tại cho các bữa còn lại; `MILD_ADJUSTMENT`: giảm thêm phần dư đã quan sát, tối đa 10% mục tiêu/ngày, không ép bù hết; `EXTEND`: gửi thêm `extend_days` (1–14) để kéo dài lịch, lặp món từ plan hiện tại. Không cam kết đạt cân nặng trong hạn mới và không sửa goal_type/hồ sơ người dùng.
- Đây là điều chỉnh **khẩu phần món hiện có**, chưa sinh món mới bằng AI. Kcal, macro và khối lượng gốc thay đổi cùng tỷ lệ. Mỗi bữa giới hạn thay đổi ±10% so với bản plan trước lần điều chỉnh; đây là giới hạn sản phẩm, không phải xác nhận chế độ ăn phù hợp về y khoa. Nếu không bù được phần dư, trả cảnh báo thay vì ép giảm tiếp.
- Bảo vệ ngày trước mốc, bữa trước `from_meal_index`, bữa đã đóng/bỏ qua và mọi bữa cùng ngày/loại đã có nhật ký (kể cả nhật ký ghi tự do). Bữa ghi một phần cũng giữ nguyên toàn bữa. Không đổi vị trí món/bữa đã check-in.
- Phần dư được ước tính trên ngày và loại bữa có nhật ký; không coi bữa chưa ghi là ăn 0. Response luôn có `DIARY_MAY_BE_INCOMPLETE`. Mục tiêu kcal lấy từ hồ sơ hiện tại, không lấy kcal do client tự truyền. Macro không biết vẫn null.
- Response có `preview_id`, `expires_at` (30 phút), `applied=false`, `items`, `date_to`, `goal_snapshot`, `summary` (chiến lược, mục tiêu, dư đã quan sát, mức giảm ước tính và danh sách bữa thay đổi), `warnings`.
- `POST /nutrition/plans/:id/replan-apply`, body `{ "preview_id": "UUID" }`: cập nhật **cùng plan**, không tạo nhật ký hoặc đổi plan khác. Bản xem trước chỉ lưu phiên bản trước/sau, chưa thay lịch. Khi áp dụng, kiểm tra lại fingerprint plan, nhật ký, trạng thái bữa, mục tiêu và ngày hiện tại; khác hoặc hết hạn trả 409 `STALE_PREVIEW`. Gọi lại bản đã áp dụng không cập nhật thêm.
- Chỉ cho chủ sở hữu điều chỉnh plan ACTIVE, không phải template, từ hôm nay trở đi trong lịch hiện có. Lưu revision trước/sau trong `nutrition_plan_revisions`; transaction SERIALIZABLE bảo vệ apply. Lỗi xung đột transaction có thể cần tạo lại preview.
- Migration `031-plan-revisions.sql` tự chạy khi khởi động; chưa áp dụng trực tiếp lên DB. Chưa sửa FE.

### Trạng thái bữa

- `POST /nutrition/plans/:id/meals/finish`, body `{ "date": "2026-12-03", "meal_index": 1 }`.
- Bữa chưa có check-in: trả 400 `EMPTY_MEAL`; gửi thêm `"skip": true` để xác nhận bỏ bữa. Không cho bỏ bữa có check-in. Kết thúc lại bữa đã đóng trả trạng thái hiện có và không ghi nhật ký/cộng kcal lần nữa.
- `POST /nutrition/plans/:id/meals/reopen`, cùng date/meal_index, mở lại để bổ sung check-in. Check-in vào bữa đóng trả 409 `MEAL_CLOSED`.
- `GET /nutrition/plans/:id/meals/state?date=2026-12-03&meal_index=1` đọc trạng thái và đối chiếu, không thay đổi dữ liệu.
- Response: `plan_id`, `date`, `meal_index`, `meal_type`, `status` (`NOT_STARTED`, `IN_PROGRESS`, `FINISHED`, `SKIPPED`), `finished_at`, `can_reopen`; `summary` gồm `planned_items`, `checked_in_items`, `not_eaten_items`, `pending_items`; `planned` và `actual` gồm `kcal`, `protein_g`, `carbs_g`, `fat_g`, `macros_complete`. Macro thiếu là null. Khi chưa đóng, món chưa ghi là pending, không tự coi là không ăn.
- Chỉ tổng hợp nhật ký đã liên kết chính xác với plan/ngày/bữa; món ghi tự do hoặc món thay thế chưa có liên kết không tự cộng vào bữa này. Chưa có endpoint liên kết món thay thế. Kết thúc bữa không đồng nghĩa tuân thủ đầy đủ và không đổi công thức điểm adherence.
- Chỉ chủ sở hữu được xem/thay đổi. Thay đổi chỉ áp dụng cho plan ACTIVE, không phải template, ngày nằm trong plan và không ở tương lai. Đọc vẫn được khi plan đã kết thúc. Đóng/mở và check-in dùng chung khóa plan trong transaction. Tổng thực ăn được tính từ nhật ký hiện có, không phải snapshot đóng bữa; xóa nhật ký sẽ làm tổng thay đổi nhưng không tự mở lại bữa.
- Migration `030-plan-meal-states.sql` tự chạy lúc khởi động; chưa áp dụng trực tiếp lên database hiện hành. Chưa sửa frontend.

### Ghi nhận món đã ăn

`POST /nutrition/plans/:id/check-ins` (JWT):

```json
{ "date": "2026-12-03", "meal_index": 1, "item_index": 0, "weight_g": 250 }
```

- `meal_index` là vị trí từ 0 trong `days[].meals`; `item_index` là vị trí từ 0 trong `meal.items` nếu có. Với plan AI hiện tại, mỗi bữa dùng `suggestion` đại diện cho một khẩu phần/món tổng hợp: bỏ `item_index` hoặc gửi 0, khối lượng là tổng khẩu phần đó, không phải khối lượng riêng từng nguyên liệu.
- Backend lấy `weight_g`, kcal và macro gốc của món đã lưu trong plan; mỗi giá trị mới = giá trị gốc × gram đã ăn / gram gốc. Không nhận kcal/macro từ request check-in. Đây vẫn là ước tính dinh dưỡng theo khẩu phần, không phải số liệu đo thực nghiệm.
- Chỉ nhận plan ACTIVE của chính người dùng, ngày trong lịch và không ở tương lai; món phải tồn tại. Khối lượng thực ăn >0, tối đa 10.000g. Nếu plan cũ/fallback thiếu khối lượng gốc hoặc macro, trả 400; không giả định khẩu phần gốc là 100g. Prompt AI mới yêu cầu khối lượng khẩu phần gốc bằng gram.
- Response có `checked_in=true`, `nutrition_source=PLAN_PORTION_ESTIMATE`, `meal` chứa món nhật ký với `weight_g`, kcal/macro đã quy đổi, `plan_id`, `plan_date`, `plan_meal_index`, `plan_item_index`. Tạo nhật ký và tăng tổng kcal ngày trong cùng transaction. Trùng cùng plan/ngày/bữa/món trả 409, có unique index và khóa transaction bảo vệ request đồng thời.
- Đối chiếu plan trả `actual.meals[].check_ins` để FE xác định món đã check-in. Nhật ký cũ không được tự suy đoán là check-in. Điểm adherence hiện vẫn giữ công thức cũ.
- Muốn đổi khối lượng: xóa bữa check-in rồi gửi lại; sửa trực tiếp items của bữa check-in bị chặn để không mất liên kết. Xóa bữa cũng xóa check-in đi kèm, cho phép ghi lại.
- Migration `029-plan-check-ins.sql` tự chạy khi backend khởi động; chưa chạy trực tiếp trên DB hiện hành. FE cần tích hợp endpoint mới.

### Phân bữa và lịch thực đơn

- `POST /ai/suggest-menu`: gửi `{ "date": "2026-12-03" }` để gợi ý cả ngày, hoặc thêm `meal_type` để chọn một bữa. Response `data.date` là ngày áp dụng, `data.meals[]` có `meal_type`, `items[]`, `total_kcal` và tổng macro của từng bữa. Mỗi item cũng có `meal_type`. `data.items` vẫn giữ danh sách phẳng để tương thích; `data.meal_type=null` khi gợi ý cả ngày. Ngày có đủ BREAKFAST/LUNCH/DINNER; fallback khi không xác minh được dị ứng có thể trả các bữa với items rỗng, kèm lý do.
- `POST /ai/suggest-plan`: gửi `{ "start_date": "2026-12-03", "period": "WEEK" }` cho 7 ngày, hoặc `period="MONTH"` cho một tháng kể từ ngày bắt đầu. Một tháng kết thúc trước cùng ngày tháng sau (ngày đích được chặn ở ngày cuối tháng nếu cần). Có thể gửi `duration_days` từ 1 đến 31 để ghi đè độ dài. Mặc định hôm nay và 7 ngày.
- Response kế hoạch có `start_date`, `end_date`, `duration_days`, `days[]`. Từng ngày có `day` (từ 1), `date` (YYYY-MM-DD), `total_kcal`, tổng macro, `meals[]` theo thứ tự BREAKFAST/LUNCH/DINNER. Mỗi bữa có `suggestion`, `kcal`, `protein_g`, `carbs_g`, `fat_g`. Backend kiểm tra đủ ngày và đủ ba bữa; không tin số thứ tự ngày do AI tự đặt. Fallback cũng được gắn ngày tương ứng.
- API chỉ tạo gợi ý, không tự ghi nhật ký. Khi lưu kế hoạch, gửi `date_from=start_date`, `date_to=end_date`, `items=days`. Nếu không gửi `date_to`, backend tính theo số ngày trong `items`, không cố định 7 ngày.

### Macro theo khẩu phần

- `POST /ai/analyze-food`: trả `protein_g`, `carbs_g`, `fat_g` cùng cấp với `estimated_kcal`, theo khẩu phần trong ảnh hoặc `weight_g` đã gửi.
- `POST /ai/suggest-menu`: mỗi item có ba trường macro; menu có `total_protein_g`, `total_carbs_g`, `total_fat_g`, `macros_complete`.
- `POST /ai/suggest-plan`: mỗi bữa có macro và mỗi ngày có tổng macro. Fallback dùng cùng cấu trúc.
- Khi tạo/sửa bữa ăn, gửi ba trường macro trong từng `items[]` để giữ số liệu từ kết quả quét/gợi ý. Các trường này tùy chọn để tương thích client cũ. Với catalog, client tính số liệu trên 100g theo khối lượng khẩu phần trước khi gửi.
- Dashboard, lịch sử, thống kê tuần và đối chiếu kế hoạch trả tổng macro. Dashboard/thống kê tuần cũng ánh xạ các trường cũ `total_protein`, `total_carbs`, `total_fat` sang tổng mới.
- Macro là số gram không âm hoặc `null` nếu chưa biết. Nếu một món thiếu một macro, tổng tương ứng là `null` và `macros_complete=false`; không công bố tổng thiếu dữ liệu như tổng đầy đủ. Ngày không có món có tổng 0. Tổng được tính lại từ món nên sửa/xóa bữa không làm tồn số liệu cũ.
- Migration `028-meal-macros.sql` tự chạy khi backend khởi động. Dữ liệu bữa ăn cũ giữ macro `null`, không tự suy đoán từ kcal. Chưa thay đổi frontend trong repository backend này.

`GET /legal` trả phiên bản, điều khoản, chính sách và miễn trừ y tế cho MVP.
`GET /wellness/consent` kiểm tra phiên bản đã đồng ý.
`POST /wellness/consent` nhận `{"version":"2026-11-14","accepted":true}`, lưu thời điểm trên server.
Mobile cần hiển thị nội dung và gọi xác nhận sau thao tác người dùng.

`POST /auth/logout` thu hồi tất cả token của tài khoản và xóa push token.
Đổi/quên mật khẩu cũng thu hồi token cũ; sau đổi mật khẩu cần đăng nhập lại.
Bật `REQUIRE_REGISTRATION_OTP=true` để chặn đăng ký trực tiếp; mặc định giữ đường cũ tương thích mobile.
Mobile chuyển sang `/auth/register/request-otp` rồi `/auth/register/verify-otp` trước khi bật cờ này.

## Kiểm tra

```sh
npm test -- --runInBand
npm run build
node scripts/prepare-mvp-verification.cjs
psql -v ON_ERROR_STOP=1 -f .cache/mvp-verification.sql
```

SQL kiểm tra tạo schema riêng trong transaction rồi rollback, bao gồm chạy migration hai lần,
calo không bị ghi đè, thêm/xóa bữa và bài tập, streak nước, lịch sử cân nặng và consent idempotent.

Tham khảo phương trình: [Mifflin–St Jeor](https://pubmed.ncbi.nlm.nih.gov/2305711/),
[Roza–Shizgal](https://pubmed.ncbi.nlm.nih.gov/6741850/).
