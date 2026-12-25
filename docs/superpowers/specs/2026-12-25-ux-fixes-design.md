# Sửa UX trước ngày giải: thiết kế ngắn (2026-12-25)

Trạng thái: đã duyệt 2026-12-25. Bổ sung cho [bản thiết kế chính](2026-12-23-flag-tournament-design.md), mục 7 và 8.
**[Tự quyết]** là điều người viết tự chọn. Nguồn: bản kiểm tra UX trên điện thoại giả lập (Chromium 360 × 640, WebKit
390 × 664), đã đối chiếu lại với code.

## Ý định

Ngày giải không được có số sai và không mất thời gian ở sân. Việc gì gây sai dữ liệu làm trước, việc gì chỉ chưa đẹp để sau.

## Xếp hạng [Tự quyết]

| Hạng | Vấn đề (số trong bản kiểm tra) | Vì sao ở hạng này | Đợt này |
|---|---|---|---|
| 1 | Lưu kết quả tay 0–0 chỉ bằng một chạm (1) | Sai bảng xếp hạng, có thể sai cặp chung kết, không có gì báo | Sửa |
| 2 | Bấm không thấy phản hồi, chạm bị bỏ trong 300 ms không có dấu hiệu (2) | Gặp ở mọi play; tưởng đã ghi thì mất play | Sửa |
| 3 | Màn ghi ở chiều ngang bị đè nút (3) | Hoàn tác đè lên Sack: chạm nhầm là mất play. Chỉ xảy ra khi máy xoay ngang | Sửa |
| 4 | Tên dài bị cắt mất tên gọi (4) | Chậm và dễ chọn nhầm người; số áo vẫn đúng nên đứng sau | Sửa |
| 5 | Đội áo đen lẫn với nút Ra biên (6) | Dễ chạm nhầm, chỉ khi có đội áo đen; sửa rất nhỏ | Sửa |
| 6 | Lấy link tài biên phải mở từng trận (5) | Mất thời gian của ban tổ chức, không sai số | Sửa |
| 7 | Xóa giải nằm cuối cả bốn tab (8) | Có hỏi lại và khôi phục được, nhưng bấm nhầm thì tắt link giữa trận | Sửa |
| 8 | Trước trận đầu: "Chưa có ai." tám lần, bốn đội cùng hạng 1 (9) | Không sai, tự hết sau trận đầu | Để sau |
| 9 | Thanh bước cài đặt chỉ có số (7) | Tên bước đã có ở tiêu đề; việc làm ở nhà, không gấp | Để sau |
| 10 | Trang link hỏng chỉ có một câu (10) | Câu đó đã nói phải làm gì | Để sau |

## Chỗ bản kiểm tra chưa đúng hoặc còn thiếu

- **(10)** Nói trang link hỏng không có bước tiếp theo là **sai**: câu đang hiện là "Link này không dùng được hoặc đã được
  thay. Hỏi ban tổ chức để lấy link mới." Chỉ đúng phần không có tiêu đề.
- **(1)** Đúng, và còn thêm: xóa trống một ô rồi bấm Lưu thì app vẫn lưu **số cũ đang giữ**, không phải ô trống.
- **(2)** Đúng, nhưng nếu chỉ thêm kiểu "đang nhấn" thì chạm bị bỏ cũng trông như đã nhận. Hai phần phải làm cùng nhau.
- **(4)** Đúng với tên từ khoảng 16 ký tự ở lưới 3 cột; đa số tên ba chữ vẫn vừa.

## Cách sửa

### 1. Nhập kết quả tay

- Trận chưa đá: hai ô **trống**. Trận đang đá, chờ xác nhận, đã xong: điền sẵn tỉ số hiện có như cũ.
- Thiếu một ô hoặc số ngoài 0–200: không lưu, báo "Nhập điểm của cả hai đội, từ 0 đến 200."
- **Luôn hỏi lại**, câu hỏi nêu tên đội và số.

```
Điểm Cá Mập      Điểm Sao Đỏ          ┌ Nhập kết quả tay ──────────────┐
[          ]     [          ]    →    │ Cá Mập 14 – 6 Sao Đỏ.          │
[       Lưu kết quả         ]         │ Lưu kết quả này?               │
                                      │ [   Hủy   ]  [   Đồng ý   ]    │
                                      └────────────────────────────────┘
```

Đã cân nhắc: chỉ hỏi lại khi 0–0. Không chọn, vì gõ nhầm 41 thay 14 cũng sai như vậy. **[Tự quyết]**

### 2. Phản hồi khi bấm

- Mọi nút khi đang nhấn: thu nhỏ một chút và đổi màu về phía xám, thấy được trên cả nút tối, nút sáng và màu áo.
- Trong 300 ms sau khi đổi màn, các nút **mờ đi** và không có kiểu đang nhấn; sáng lại là bấm được. Thời gian chặn giữ nguyên.

Đã cân nhắc: rung (iPhone không hỗ trợ trên web), hàng đợi giữ lại chạm sớm (mất tác dụng chống chạm đúp). **[Tự quyết]**

### 3. Màn ghi khi xoay ngang

Màn nhắc phủ kín, chỉ khi đang ghi trận trên điện thoại nằm ngang. Xoay lại là về đúng câu hỏi đang dở, đồng hồ vẫn chạy.

```
        Xoay dọc điện thoại để ghi trận
  Trận và đồng hồ vẫn giữ nguyên. Màn không xoay thì
        tắt khóa xoay trong cài đặt máy.
```

Đã cân nhắc: bố cục riêng cho chiều ngang. Không chọn: màn chỉ cao khoảng 300–390 px, 15 cầu thủ cùng điểm, đồng hồ và Hoàn tác
không đủ chỗ với nút 46 px, lại thêm một bố cục phải thử. Bàn phím mở ở chiều dọc không được làm hiện màn nhắc. **[Tự quyết]**

### 4. Tên trên nút cầu thủ

Tên dài thì bỏ dần chữ **từ đầu**, luôn giữ tên gọi: "Nguyễn Hoàng Anh" thành "Hoàng Anh". Tên ngắn giữ nguyên. Áp dụng cho
lưới cầu thủ và ô chọn QB trước trận. Trình đọc màn hình ở lưới, danh sách play và bảng vẫn dùng tên đầy đủ.
Đã cân nhắc: hai dòng chữ (không đủ cao cho 15 người), chỉ hiện tên gọi (nhiều người trùng "Anh"). Hai người ra cùng tên rút
gọn thì phân biệt bằng số áo. **[Tự quyết]**

### 5. Ra biên, Không ai phá, Không được

Ba nút này thành nền trắng viền đen, để không giống ô cầu thủ của đội nào. Đã cân nhắc: đổi màu đen của đội; không chọn vì
đụng tới giải đã tạo. **[Tự quyết]**

### 6. Link tài biên trong tab Chia sẻ

Dưới mã QR trang chỉ xem có danh sách các trận **chưa xong**. **[Tự quyết]**

```
Link cho tài biên
Mỗi trận một link. Gửi đúng trận cho đúng tài biên.
────────────────────────────────────
08:00 · Lượt 1 Sân 1   [Chép] [Gửi]
Cá Mập - Sao Đỏ
Anh Tài, Chị Lan
```

- **Gửi** mở bảng chia sẻ của điện thoại (chọn Zalo ở đó), kèm tên trận; chỉ hiện khi trình duyệt hỗ trợ. Thẻ có mã QR cũng có
  nút **Gửi link**.
- Chạm vào tên trận để mở trang trận, nơi có mã QR và tạo link mới.
- Không có nút gửi tất cả: một tin nhiều link dễ mở nhầm trận, và link đầu tiên mở ra là nhận quyền ghi.

### 7. Xóa giải

Giải đang dùng: nút vào trong mục gập **Cài đặt giải**. Giải đã lưu trữ không có mục đó nên nút ở nguyên cuối trang. Lưu trữ
không đổi. **[Tự quyết]**

## Không làm đợt này

Hạng 8, 9, 10 ở trên. Cũng không đổi API, dữ liệu, thời gian chặn chạm đúp, bố cục cho máy tính bảng.
Chưa kiểm tra được: máy thật, ngoài nắng, trình đọc màn hình. Kiểu đang nhấn, độ mờ 300 ms và nút Gửi được thêm vào
[buổi chạy thử](../../rehearsal.md).
