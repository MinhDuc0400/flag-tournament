# Sửa giao diện sau bản kiểm tra UI: thiết kế ngắn (2026-12-25)

Trạng thái: đã duyệt 2026-12-25. Bổ sung cho [bản thiết kế chính](2026-12-23-flag-tournament-design.md), mục 7, 8, 10 và 11.
**[Tự quyết]** là điều người viết tự chọn. Nguồn: năm mục A đến E của bản kiểm tra UI, đã đối chiếu lại với code. Mục A đã
chạy thử lại bằng test tạm trên máy chủ giả, rồi xóa test đó.

## Thứ tự

| Thứ tự | Việc | Vì sao |
|---|---|---|
| A | Link tài biên trắng trang khi kết quả được nhập tay | Lỗi thật: tài biên kẹt, và có lúc thấy sai tỉ số |
| B | Thẻ trận khó phân biệt | Màn được mở nhiều nhất, ở cả ban tổ chức và người xem |
| C | Bảng cầu thủ quá dài | Người xem phải cuộn nhiều mới thấy bảng cần |
| D | Một màu mang nhiều nghĩa | Dễ hiểu nhầm, không làm sai số |
| E | Nút xác nhận xóa giống mọi nút khác | Có hỏi lại và khôi phục được giải, nên đứng cuối |

## Chỗ nhận định ban đầu chưa đúng hoặc còn thiếu

- **A, thiếu:** trận **đã bắt đầu** rồi mới nhập tay không trắng trang, nhưng hiện tỉ số cộng từ play kèm chữ "Đã xác nhận".
  Đó là **tỉ số sai**: bảng xếp hạng dùng số nhập tay.
- **A, thiếu:** máy đang mở sẵn không trắng ngay. Nó báo "Trận đã đóng..." kèm nút Thử lại; bấm Thử lại hoặc tải lại trang
  mới trắng.
- **A, "trắng mãi":** đúng khi kết quả nhập tay còn đó. Nếu ban tổ chức bỏ kết quả thì **tải lại trang** ghi tiếp được, nhưng
  trang trắng không nói điều này.
- **D, thiếu nghĩa:** đỏ còn là đồng hồ **hết giờ** ở màn ghi, giống hệt màu ô tỉ số của đội áo đỏ ngay bên cạnh. Vàng còn là
  nhãn QB ở tab Đội, nhãn "Tự chọn" và quả bóng ở màn ghi. Đếm được 16 chỗ ghi cứng mã đỏ ngoài danh sách màu đội.
- **B, thiếu:** vạch màu của ô chưa có đội (Hạng 1 vòng tròn) là đen, trông như đội áo đen.

## A. Trang của tài biên khi kết quả được nhập tay

Nguyên nhân: máy chủ trả lời "đã đóng" và gửi về trận đã xong, `live` rỗng. Trang giấu lời báo vì trận đã xong, không có play
chưa gửi để liệt kê, và phần tổng kết cần `live`. Cả ba phần đều trống.

| Trường hợp | Hiện nay | Sau khi sửa |
|---|---|---|
| Máy mới mở link | Trắng | Trang dưới đây |
| Máy đang mở, chưa bắt đầu | Lời báo đóng; Thử lại thì trắng | Tự chuyển sang trang dưới đây ở lần gửi kế tiếp (tối đa khoảng 15 giây) |
| Trận đã bắt đầu | Tỉ số từ play, "Đã xác nhận" | Trang dưới đây với tỉ số nhập tay, kèm danh sách play |
| Kết quả bị bỏ sau đó | Phải tự nghĩ ra việc tải lại | Bấm **Kiểm tra lại** thì ghi tiếp được |
| Còn play chưa gửi | Có danh sách | Vẫn có, nằm trên cùng |

```
┌──────────────────────────────┐
│ Play chưa gửi từ máy này ... │  chỉ khi có
│  • #4 Huy pull flag          │
├──────────────────────────────┤
│ Ban tổ chức đã nhập kết quả  │
│ Lượt 2 Sân 1                 │
│ ┌───────────┐ ┌───────────┐  │
│ │  Cá Mập   │ │  Sao Đỏ   │  │
│ │    14     │ │     6     │  │
│ └───────────┘ └───────────┘  │
│ Bảng xếp hạng tính theo tỉ   │
│ số này. Máy này chỉ xem.     │
│ [       Kiểm tra lại       ] │
│ Bấm khi ban tổ chức báo đã   │
│ bỏ kết quả nhập tay.         │
│ Danh sách play               │  chỉ khi trận đã có play
└──────────────────────────────┘
```

- **Thêm một trường vào API [Tự quyết]:** `manual` (hai số hoặc null) trong bản chụp trận gửi cho máy ghi. Máy chủ đã có sẵn số
  này, tỉ số vốn công khai ở trang chỉ xem, không đổi cơ sở dữ liệu. Đã cân nhắc chỉ báo bằng lời, không có số: đủ cho trang
  trắng nhưng không sửa được trường hợp hiện sai tỉ số.
- Máy đã lưu bản cũ và đang mất mạng thì chưa biết số: hiện tên hai đội, "Trận đã đóng" và nút Kiểm tra lại, không trắng.
- **Không tự kiểm tra lại [Tự quyết]:** kiểm tra lại là xin quyền ghi. Máy bỏ quên trong túi mà tự xin thì giành mất quyền của
  người đang cần ghi.

## B. Thẻ trận

```
Chưa đá: nền trắng, viền mảnh        Đang đá: nền trắng, viền xanh dày
┌────────────────────────────┐       ┏━━━━━━━━━━━━━━━━━━━━━━━━━━━━┓
│ 09:20 · Lượt 3 Sân 1       │       ┃ 09:20 · Lượt 3 Sân 2       ┃
│                   Chưa đá  │       ┃ [Đang đá · chưa xác nhận]  ┃
│ ▌ Cá Mập                   │       ┃ ▌ Sao Đỏ                 6 ┃
│ ┆ Hạng 2 vòng tròn (nhạt)  │       ┃ ▌ Rồng Xanh             12 ┃
└────────────────────────────┘       ┗━━━━━━━━━━━━━━━━━━━━━━━━━━━━┛
Đã xong: nền xám                     Hòa, kể cả 0–0: hai đội đậm như nhau
┌────────────────────────────┐       ┌────────────────────────────┐
│ 08:00 · Lượt 1 Sân 1 Đã xong│      │ 08:00 · Lượt 1 Sân 2 Đã xong│
│ ▌ Cá Mập (nhạt, chữ mảnh) 7│       │ ▌ RỒNG XANH (đậm)         7│
│ ▌ SAO ĐỎ (đậm)           14│       │ ▌ HỔ ĐEN (đậm)            7│
└────────────────────────────┘       └────────────────────────────┘
```

- Chữ hoa trong hình chỉ để tả chữ đậm; tên đội giữ nguyên cách viết.
- **Chỉ trận đã xong mới có đội thắng [Tự quyết].** Đang đá thì hai đội như nhau: đội đang dẫn chưa phải đội thắng.
- "Chờ xác nhận" có nhãn vàng (cần chú ý), viền như trận chưa đá. Nhập tay vẫn ghi "Đã xong · Nhập tay".
- Ô chưa có đội: chữ nhạt, vạch chỉ có viền đứt, không tô màu.
- Tương phản tính theo mã màu: chữ nhạt trên nền xám 6,2:1, trên nền trắng 6,8:1; trắng trên xanh 7,6:1; đen trên vàng 14,1:1.

## C. Bảng cầu thủ

```
Số liệu chỉ tính các trận đã xác nhận.
Trung bình tính theo số trận của đội
Thiếu stats ở mọi bảng: Lượt 2 Sân 1, Lượt 2 Sân 2

Bắt bóng
Thiếu stats: Lượt 3 Sân 2            ← chỉ trận bảng này thiếu riêng
1  #8 Trần Đức Khoa            6
2  #15 Lê Minh Long            5
3  #36 Đặng Quốc Bảo           2
3  #2 Quân                     2
[ Xem tất cả 9 người ]

Flag pull
...
```

- **Thứ tự bảng [Tự quyết]:** Bắt bóng, Flag pull, TD ghi được, TD ném, Tổng điểm, Interception, Sack, MVP. Ba bảng đầu trả lời
  ba câu hay hỏi nhất. Chỉ đổi cách hiện, không đổi luật tính.
- **Đồng hạng [Tự quyết]:** hiện mọi người từ hạng 3 trở lên, tối đa 5 dòng. Nếu 5 dòng cắt giữa một nhóm đồng hạng thì ghi
  "Còn 2 người cùng hạng 1", để không ai tưởng mình kém hạng. Đã cân nhắc: cắt đúng 3 dòng (bất công khi 5 người cùng hạng 1),
  hoặc không giới hạn (đầu ngày cả chục người cùng 1 lần).
- Bảng đang mở rộng ghi trong địa chỉ trang (`full=catch,td`), nên còn nguyên khi sang trang cầu thủ rồi quay lại, và khi trang
  tự cập nhật. Đổi tab thì thu gọn lại.
- **Mức ngắn đi:** với dữ liệu trong ảnh (hai trận có stats, rất nhiều người đồng hạng) ước tính từ 5,3 còn khoảng 4 màn hình,
  không phải 1 hay 2. Càng nhiều trận thì khoảng cách càng lớn vì phần hiện ra không dài thêm. Cái được ngay là ba bảng quan
  trọng nằm trên cùng.

## D. Mỗi màu một nghĩa [Tự quyết]

| Màu | Nghĩa duy nhất | Tên trong Tailwind |
|---|---|---|
| Đỏ `#b22a12` | Lỗi, hoặc xóa | `danger` |
| Vàng `#ffe14d` | Cần chú ý. Riêng nút TD và quả bóng ở màn ghi giữ nguyên | `pick` (đã có) |
| Nâu `#8a5a00` | Chữ báo thiếu, trên nền trắng | `caution` |
| Đen | Đang chọn; nút xác nhận thường | `ink` (đã có) |
| Xanh lá `#14603a` | Màu của app: nút chính, đang diễn ra | `turf` (đã có) |

Đổi: "Đang đá" từ đỏ sang nhãn xanh; đồng hồ hết giờ từ đỏ sang vàng chữ đen (vẫn có tiếng bíp và số 0:00); thể thức đang
chọn và nhãn "Tự chọn" từ vàng sang đen; nhãn QB ở tab Đội từ vàng sang xám. Màu đội, kể cả đội đỏ, không đổi.

## E. Nút xác nhận xóa

- Nút đỏ và nói đúng việc sẽ làm khi **bỏ đi một thứ đã nhập**: **Xóa giải**, **Xóa play**, **Xóa cầu thủ**. Xóa play và xóa cầu
  thủ còn đáng hơn xóa giải, vì app không có nút khôi phục cho hai việc này.
- Giữ nút đen "Đồng ý" **[Tự quyết]**: tạo link mới, bỏ kết quả nhập tay, lưu trữ, tạo lại lịch, ghi tiếp trên máy này, sang
  hiệp, kết thúc trận, rời màn sửa. Câu hỏi đã nói rõ hậu quả; đỏ khắp nơi thì mất tác dụng.

## Không làm đợt này

- Thứ tự play, chiều cao đầu trang, cỡ chữ: theo yêu cầu.
- Kết quả nhập tay cho trận mà tài biên **đã xác nhận trên máy đang mở**: máy đó hiện tỉ số của mình tới khi tải lại trang.
- Màn hình ngoài nắng, điện thoại thật và trình đọc màn hình chưa được kiểm tra.
