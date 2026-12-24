# Ghi người bắt bóng ở mức Cơ bản: thiết kế ngắn (2026-12-24)

Trạng thái: đã duyệt 2026-12-24. Bổ sung cho [bản thiết kế chính](2026-12-23-flag-tournament-design.md), mục 6, 7, 10.
**[Bạn]** là điều bạn quyết, **[Tự quyết]** là điều người viết tự chọn.

## Ý định

Sau trận, bạn muốn biết **ai bắt bóng nhiều, ai pull nhiều, ai bắt TD**, mà tài biên không phải bấm nhiều hơn đáng kể.
**[Bạn]** Pull và TD đã có bảng. Mức Cơ bản chưa ghi người bắt, và chưa mức nào có bảng bắt bóng.

**Không làm:** số yard, giờ của từng play, hai máy ghi một trận, điền bù sau trận theo video.

## Các cách đã cân nhắc

- **A. Mức Cơ bản hỏi thêm người bắt. [Bạn chọn]** Ghi xong ngay trong trận, đổi lại thêm 1 chạm mỗi play có người bắt hoặc chạy.
- B. Ghi pull trước, điền người bắt sau: trong trận nhẹ như cũ, nhưng phải có người xem lại video.
- C. Bật "từng play tấn công" như hiện có: ít phải sửa nhất, nhưng thêm nút Ném trượt không giúp trả lời ba câu trên.

## Các mức stats

| Loại | Chỉ điểm | Gọn (mới) | Cơ bản | Đầy đủ |
|---|---|---|---|---|
| Flag pull, interception, sack | | ✓ | ✓ | ✓ |
| Người bắt, người chạy | | | ✓ (mới) | ✓ |
| Ném trượt | | | | ✓ |
| Phá bóng (cần bật Ném trượt) | | | | ✓ |

- **Gọn** chính là mức Cơ bản hiện nay, 2 chạm cho một flag pull. Dùng cho trận thiếu người: tài biên hoặc ban tổ chức
  chọn cho riêng trận đó trước khi bắt đầu, như các mức khác. **[Tự quyết]**
- Mặc định khi tạo giải vẫn là **Cơ bản**, theo nghĩa mới.
- Dòng "Từng play tấn công" tách thành "Người bắt, người chạy" và "Ném trượt". Muốn bật Ném trượt thì phải bật dòng trước.
- Giải đã tạo giữ nguyên cách ghi: Cơ bản cũ thành Gọn, Đầy đủ cũ vẫn là Đầy đủ. Play đã ghi không đổi.

## Màn ghi trận, mức Cơ bản

```
┌────────────┬────────────┐
│  Bắt được  │     TD     │
├────────────┼────────────┤
│    Chạy    │Interception│
├────────────┼────────────┤
│    Sack    │    Khác    │
└────────────┴────────────┘

Bắt được → Ai bắt? #12 → Ai pull flag? #4   (3 chạm)
Chạy     → Ai chạy? #7 → Ai pull flag? #4   (3 chạm)
```

- Không còn nút Pull flag ở mức này, vì câu hỏi pull nằm trong Bắt được và Chạy, giống mức Đầy đủ.
- Không ai pull thì chọn **Ra biên**. Không kịp nhìn thì chọn **Chưa rõ ai** ở câu đó, câu còn lại vẫn được tính.
- Ném trượt thì không bấm gì.
- Sửa, chèn play trong danh sách play theo đúng các loại của mức này.

## Thống kê

- Thêm bảng **Bắt bóng**, xếp ngay sau bảng TD, chỉ hiện khi giải có ghi người bắt. Tính cả cú bắt TD, không tính extra
  point. **[Tự quyết]**
- Trận ghi mức thấp hơn hoặc nhập tay được nêu là thiếu, và trung bình mỗi trận tính như các bảng khác.
- Trang cầu thủ và thống kê từng trận hiện số lần bắt, chạy. Tỉ lệ ném trúng của QB chỉ hiện khi trận có ghi Ném trượt,
  nếu không sẽ luôn là 100%.
- **Điểm MVP không đổi**: bắt bóng không cộng điểm, nên trận ghi mức Gọn không bị coi là thiếu dữ liệu MVP. **[Tự quyết]**

## Kiểm thử

- Luật tính: các nút của từng mức, luồng 3 chạm, "Ra biên", "Chưa rõ ai", bảng Bắt bóng, trận thiếu dữ liệu, MVP không đổi.
- Giải và trận lưu theo kiểu cũ mở lại đúng mức, đúng số.
- Màn ghi ở 360 × 640: không cuộn ngang, nút cao ít nhất 46 px, trên Chromium và WebKit.

## Để người xây tự quyết

Tên trường dữ liệu, cách đọc dữ liệu cũ, câu chữ mô tả các mức.
