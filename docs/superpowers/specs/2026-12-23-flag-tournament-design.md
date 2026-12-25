# App tổ chức giải flag football: thiết kế (2026-12-23)

Trạng thái: **đã duyệt 2026-12-23**. Tên tạm: **Flag Tournament**, thư mục dự kiến `/Users/ducnguyen/code/flag-tournament`.

Quy ước: **[Bạn]** là điều người dùng đã quyết. **[Đề xuất]** là điều đã nêu trong lúc trao đổi và không bị phản đối.
**[Tự quyết]** là điều người viết thiết kế chọn để bản này đủ xây, chưa nói tới trước đó.

## 1. Ý định

Chạy giải flag football 5v5 nội bộ sắp tới mà không dùng Reclub, vì Reclub rất khó dùng. Hiện nay sau mỗi trận chỉ biết
thắng thua, rồi phải tự tính hiệu số và xếp hạng lại. Không đủ người để biết ai ném, ai bắt TD nhiều nhất, ai pull flag
nhiều nhất.

App thành công khi:

- Một giải thật 4 đội, 2 sân cùng lúc, vòng tròn rồi chung kết, chạy trọn vẹn trên app.
- Không ai phải tính hiệu số hay xếp hạng bằng tay.
- Hết giải trả lời được ngay: ai ném TD, ghi TD, pull flag nhiều nhất.
- Người ghi chưa dùng app bao giờ vẫn ghi được, chỉ cần một điện thoại cho mỗi trận.

## 2. Mục tiêu, ngoài phạm vi, điều phải tránh

**Mục tiêu MVP**

- Tạo giải: tên, thể thức, đội, thành viên, trọng tài, số sân, luật giờ, mức stats.
- Tự tạo lịch, tự xếp hạng, tự điền cặp đấu vòng sau.
- Màn ghi trận kiểu "Từng bước": đồng hồ, điểm, stats.
- Ranking cầu thủ trong giải.
- Trang chỉ xem cho cầu thủ và khán giả.
- Mobile first: mọi việc, kể cả tạo giải, làm được trên điện thoại rộng 360 px.
- **[Bổ sung 2026-12-24]** Lưu trữ giải đã xong để sau xem lại, và xóa giải (khôi phục được). **[Bạn]** Không có xóa vĩnh
  viễn. **[Tự quyết]**

**Ngoài phạm vi MVP**

- Môn khác, số người khác 5v5, giải khác 4 đội.
- Ranking cộng dồn qua nhiều giải (chỉ giữ đường dữ liệu, xem mục 5).
- Số yard, lỗi phạt, play clock, điểm danh cầu thủ.
- Nhiều người cùng quản lý một giải, đăng ký trực tuyến, thu phí, thông báo đẩy, ảnh và video.
- Kết nối dữ liệu với Flagbook.

**Điều phải tránh (có là coi như hỏng, dù tính năng chạy được)**

- Mất play đã ghi vì mất mạng, khóa màn hình, tải lại trang hoặc hết pin rồi mở lại.
- Tỉ số trên app khác tỉ số thật mà không có cách sửa nhanh.
- Bắt tài biên tạo tài khoản hoặc học cách dùng trước.
- Trận không chạy được vì thiếu người ghi stats.

## 3. Ràng buộc

- App riêng, database riêng. **[Bạn]** Chỉ tham khảo cách làm của Flagbook (`/Users/ducnguyen/code/playbook`), không dùng
  chung dữ liệu, không sửa repo đó.
- Mạng ngoài sân có thể chập chờn.
- Màn ghi trận dùng ngoài nắng, một tay, vừa xem vừa bấm.
- Chữ trên app là tiếng Việt, thuật ngữ bóng giữ tiếng Anh (TD, flag pull, sack…), giống Flagbook.
- Ngày thi đấu chưa chốt. Nếu gấp, cắt theo thứ tự ở mục 13.

## 4. Các cách xây đã cân nhắc

1. **Lưu trên máy trước, gửi lên sau (đã chọn).** Web app cùng bộ công nghệ với Flagbook. Mỗi play lưu ngay trên điện
   thoại, có mạng thì gửi. Mỗi trận một máy ghi nên không cần trộn dữ liệu. Đổi lại: người xem thấy tỉ số chậm vài giây,
   đổi máy giữa trận cần có mạng.
2. **Dịch vụ cập nhật trực tiếp (Supabase, Firebase).** Tỉ số lên gần như tức thì, ít phải tự viết phần đó. Đổi lại:
   thêm một nền tảng mới, và với Supabase vẫn phải tự làm phần mất mạng.
3. **Mọi máy giữ đủ dữ liệu giải.** Cả ban tổ chức cũng làm việc được khi mất mạng. Đổi lại: khó và lâu nhất vì phải xử
   lý khi hai máy sửa cùng một chỗ.

Chọn cách 1 vì đúng rủi ro lớn nhất (mất play khi mất mạng) mà không gánh phần khó của cách 3. Với giải nội bộ, chậm vài
giây không đáng để thêm nền tảng như cách 2.

## 5. Người dùng và dữ liệu

| Ai | Vào bằng gì | Làm được gì |
|---|---|---|
| Ban tổ chức | Đăng nhập Google **[Đề xuất]** | Tạo và sửa mọi thứ trong giải của mình |
| Tài biên | Link hoặc QR của từng trận, không tài khoản **[Đề xuất]** | Ghi đúng trận đó |
| Tài chính | Trên chính máy của tài biên **[Đề xuất]** | Xem lại và xác nhận kết quả |
| Cầu thủ, khán giả | Một link chỉ xem của giải **[Đề xuất]** | Lịch, tỉ số, bảng xếp hạng, ranking |

Ai đăng nhập cũng tạo được giải của riêng mình; mỗi giải có một chủ. **[Tự quyết]** Link chỉ xem khó đoán và không cho
máy tìm kiếm lập chỉ mục. Trang này chỉ có tên và số áo cầu thủ, không có email. **[Tự quyết]**

**Dữ liệu chính**

- **Cầu thủ:** danh sách dùng chung của ban tổ chức, không thuộc riêng giải nào. Đây là đường mở rộng sang ranking nhiều
  giải. **[Bạn: tính trong giải trước, giữ đường mở rộng]**
- **Giải:** tên, ngày, môn (chỉ có `flag-5v5`), các cài đặt ở mục 6.
- **Đội:** tên, màu, danh sách thành viên. Mỗi thành viên trỏ tới một cầu thủ, có số áo trong giải và dấu "QB chính".
- **Trọng tài:** tên. Mỗi trận gắn một tài chính và, nếu giải dùng 2 tài, một tài biên.
- **Trận:** vòng, lượt, sân, giờ dự kiến, hai đội (có thể còn trống, ví dụ "Hạng 1"), trạng thái, cài đặt riêng nếu có.
- **Play:** từng sự kiện trong trận, theo thứ tự.

**[Bổ sung 2026-12-24] Trạng thái của giải:** đang dùng, **đã lưu trữ** hoặc **đã xóa**. Chỉ chủ giải đổi được, và đổi
lại được bất cứ lúc nào; không dòng dữ liệu nào bị bỏ đi.

- Lưu trữ chỉ làm được khi giải đã xong (đã có hạng chung cuộc). Giải lưu trữ chỉ xem được, link xem vẫn chạy.
- Xóa được giải bất kỳ, kể cả khi đang đá. Link xem và link tài biên ngừng hoạt động cho tới khi khôi phục. Xóa một giải
  đã lưu trữ thì khôi phục sẽ trở về lưu trữ.
- Giải đã lưu trữ hoặc đã xóa không sửa được gì; trang đang mở ở máy khác mà lưu vào sẽ được báo và tải lại.

**Nguyên tắc:** danh sách play là nguồn gốc duy nhất. Tỉ số, box score, bảng xếp hạng và ranking luôn được tính lại từ
play của trận, không lưu thành số riêng để sửa tay. Nhờ vậy sửa một play là mọi bảng tự đúng. Ngoại lệ duy nhất là trận
nhập kết quả tay (mục 8).

Luật tính của flag 5v5 (điểm, loại play, xếp hạng, xếp cặp) nằm trong một phần thuần logic, tách khỏi giao diện và
database, để sau này thêm môn khác. Không xây khung đa môn trong MVP. **[Tự quyết]**

## 6. Tạo giải

Trình tự trên điện thoại, mỗi bước một màn, thoát ra vào lại vẫn còn:

1. **Tên giải và ngày.**
2. **Đội:** đúng 4 đội. Thêm thành viên từng người, hoặc dán cả danh sách, mỗi dòng "số áo tên" (ví dụ `7 Duy`), hoặc
   chọn lại từ danh sách cầu thủ cũ. Mỗi người cần số áo hoặc tên, không bắt buộc cả hai (sửa 2026-12-25); số áo không trùng trong một đội. Mỗi đội từ
   5 đến 15 người. **[Tự quyết]**
3. **Thể thức:** **[Đề xuất, cả ba]**
   - Vòng tròn: 6 trận.
   - Vòng tròn + chung kết: 7 trận, bật thêm tranh hạng 3 thì 8. **Đây là thể thức của giải sắp tới. [Bạn]**
   - Bán kết + chung kết: 3 trận, bật thêm tranh hạng 3 thì 4. Ban tổ chức xếp hạt giống 1 đến 4, đá 1–4 và 2–3.
4. **Sân và giờ:** 1 hoặc 2 sân, giờ bắt đầu, số phút cho mỗi lượt (mặc định 40). Giờ từng trận chỉ là dự kiến.
5. **Luật giờ:** xem mục 7. **[Bạn: cài trong giải]**
6. **Điểm:** điểm xếp hạng cho thắng, hòa, thua (mục 9) và hệ số MVP (mục 10). Điền sẵn, bỏ qua được.
7. **Trọng tài và stats:** 1 hoặc 2 tài mỗi trận, danh sách trọng tài, mức stats. **[Bạn: là tùy chọn của giải]**
8. **Xem lại và tạo lịch.**

Lịch vòng tròn với 2 sân, chung kết và tranh hạng 3 cùng lượt 4:

| Lượt | Sân 1 | Sân 2 |
|---|---|---|
| 1 | A – B | C – D |
| 2 | A – C | B – D |
| 3 | A – D | B – C |
| 4 | Chung kết | Tranh hạng 3 (nếu bật) |

Với 1 sân, các trận đá lần lượt theo đúng thứ tự trên, tranh hạng 3 trước chung kết. Ban tổ chức đổi được sân, giờ, thứ
tự và trọng tài của từng trận. Xếp một trọng tài vào hai trận cùng lượt thì app cảnh báo, không chặn. **[Tự quyết]**

**Sau khi trận đầu tiên bắt đầu**, thể thức và danh sách đội bị khóa. Vẫn thêm được cầu thủ, sửa tên, sửa số áo, sửa giờ
và trọng tài. Không xóa được cầu thủ đã có play. **[Tự quyết]**

### Mức stats

Luôn ghi, không tắt được vì tỉ số phụ thuộc vào chúng: TD (người ghi, người ném), extra point (người ghi), safety,
TD phòng thủ.

**[Bổ sung 2026-12-24]** ([thiết kế ghi người bắt](2026-12-24-catches-design.md))

| Loại | Chỉ điểm | Gọn | Cơ bản | Đầy đủ |
|---|---|---|---|---|
| Flag pull | | ✓ | ✓ | ✓ |
| Interception | | ✓ | ✓ | ✓ |
| Sack | | ✓ | ✓ | ✓ |
| Người bắt, người chạy | | | ✓ | ✓ |
| Ném trượt (cần bật "Người bắt, người chạy") | | | | ✓ |
| Phá bóng (cần bật Ném trượt) | | | | ✓ |

Ngoài bốn mức có sẵn, ban tổ chức bật tắt được từng dòng. Loại nào tắt thì nút và bước hỏi tương ứng biến mất. Mặc định khi
tạo giải: **Cơ bản**. Từng trận đổi được mức trước khi bắt đầu, ví dụ khi trận đó chỉ có một tài thì chọn **Gọn**.
**[Đề xuất]** Giải tạo trước ngày bổ sung giữ nguyên cách ghi: Cơ bản cũ là Gọn.

## 7. Màn ghi trận

Kiểu **Từng bước** cho mọi mức: mỗi lần hỏi một câu, ít nút, theo đúng thứ tự hành động. **[Bạn]** Hai kiểu "Hai cột" và
"Bấm số" đã bị loại. Mockup bấm được, lấy kiểu "Từng bước" làm chuẩn:
`/Users/ducnguyen/code/.superpowers/brainstorm/flag-tournament/index.html`. Mockup là bản dùng thử, không lấy code của nó
làm code thật.

### Bố cục

**[Bổ sung 2026-12-24]** ([thiết kế ghi người bắt](2026-12-24-catches-design.md)) Sơ đồ dưới là mức **Gọn**. Ở mức **Cơ bản** không có nút Pull flag, sáu nút xếp hai cột: Bắt được, TD,
Chạy, Interception, Sack, Khác; mức Đầy đủ thêm Ném trượt sau TD.

```
┌──────────────────────────────┐
│ Cá Mập ●   8:42      Sao Đỏ  │  tỉ số hai đội, ai đang tấn công,
│ 7        Hiệp 1        6     │  đồng hồ (chạm để chạy hoặc dừng)
├──────────────────────────────┤
│ Play vừa rồi ra sao?         │
│ ┌──────────────────────────┐ │
│ │        Pull flag         │ │  việc hay gặp nhất, nút rộng nhất
│ └──────────────────────────┘ │
│ ┌────────────┐┌────────────┐ │
│ │     TD     ││Interception│ │
│ ├────────────┤├────────────┤ │
│ │    Sack    ││    Khác    │ │
│ └────────────┘└────────────┘ │
├──────────────────────────────┤
│ #4 Huy pull flag   Hoàn tác │ Đổi bóng │
└──────────────────────────────┘
```

Nền luôn sáng dù máy để chế độ tối, vì dùng ngoài nắng. Nút khi ghi play cao ít nhất 46 px. Đội có hơn 8 người thì lưới
cầu thủ chuyển sang 3 cột, không phải cuộn với tối đa 15 người trên màn 360 × 640. **[Tự quyết]**

**[Bổ sung 2026-12-25]** ([sửa UX trước ngày giải](2026-12-25-ux-fixes-design.md))

- Nút đang nhấn thì thu nhỏ và đổi màu về phía xám. Trong 300 ms sau khi đổi màn, các nút mờ đi: chạm lúc đó bị bỏ qua.
- Tên dài trên lưới cầu thủ và ô chọn QB bỏ dần chữ từ đầu, luôn giữ tên gọi.
- Ra biên, Không ai phá và Không được là nút nền trắng viền đen, để không giống ô cầu thủ.
- Điện thoại nằm ngang khi đang ghi trận thì màn nhắc xoay dọc phủ kín; trận và đồng hồ giữ nguyên.

### Trước trận

Chọn đội tấn công trước và QB của mỗi đội (điền sẵn QB chính), rồi bấm bắt đầu. Mức Chỉ điểm bỏ câu hỏi đội tấn công.
Trận chỉ bắt đầu được khi đã biết cả hai đội.

Tài biên cũng đổi được mức stats và luật giờ của trận ngay trên màn này, kể cả khi mất mạng, vì họ là người biết hôm đó có mấy
tài. Trận đã bắt đầu thì khóa hai mục này. **[Tự quyết]**

### Trong trận

**[Bổ sung 2026-12-24]** ([thiết kế ghi người bắt](2026-12-24-catches-design.md)) Bắt được và Chạy có từ mức Cơ bản, Ném trượt chỉ có ở mức Đầy đủ (câu "Ai phá bóng?" chỉ
hỏi khi bật Phá bóng). Ném trượt ở mức thấp hơn thì không bấm gì.

| Nút | App hỏi | Ghi nhận | Bóng sang |
|---|---|---|---|
| Pull flag | Ai pull flag? | 1 flag pull | giữ nguyên |
| TD | Ai ghi TD? | +6, 1 TD cho người ghi, 1 TD ném cho QB. TD ném cũng là 1 lần ném trúng và 1 lần bắt | hỏi extra point trước |
| Extra point | Ai ghi? Chọn 1 điểm (sẵn) hoặc 2 điểm; hoặc "Không được" | +1 hoặc +2 cho đội và người ghi | đội không ghi TD |
| Interception | Ai interception? | 1 interception | đội vừa bắt được bóng |
| Sack | Ai sack? | 1 sack, không tính thêm flag pull | giữ nguyên |
| Bắt được | Ai bắt? → Ai pull flag? hoặc "Ra biên" | 1 lần bắt, 1 lần ném trúng cho QB, 1 flag pull | giữ nguyên |
| Ném trượt | Ai phá bóng? hoặc "Không ai phá" | 1 lần ném trượt cho QB, 1 phá bóng nếu có | giữ nguyên |
| Chạy | Ai chạy? → Ai pull flag? hoặc "Ra biên" | 1 lần chạy, 1 flag pull | giữ nguyên |
| Khác → Safety | Đội nào, ai? | +2 cho đội phòng thủ và người đó | đội vừa ghi safety |
| Khác → TD phòng thủ | Ai ghi TD? | +6 cho đội phòng thủ, 1 TD cho người ghi, rồi hỏi extra point | đội không ghi TD |
| Khác → Chỉnh điểm | Đội nào, cộng hay trừ mấy điểm, lý do | chỉ đổi tỉ số, không vào stats cầu thủ | giữ nguyên |

- **Chỉ có một nút TD. [Bạn]** App tự tính công ném cho QB đang chơi. Nếu chính QB ghi điểm thì hiểu là tự chạy. TD chạy
  do người khác ghi thì màn extra point có nút "TD chạy, #7 không ném" để sửa bằng một chạm.
- **Extra point ghi người đạt được. [Bạn]** Không tính công ném extra point. **[Tự quyết]**
- Câu hỏi nào về cầu thủ cũng có "Chưa rõ ai". Điểm vẫn tính cho đội, bổ sung tên sau.
- Mức Chỉ điểm không theo dõi ai đang tấn công. Màn chính là hai nút lớn "TD +6", mỗi đội một nút, và nút Khác.
- TD phòng thủ có thêm câu "Từ interception?". Trả lời có thì cộng luôn 1 interception cho người ghi. Interception, kể cả loại
  này, tính là 1 lần ném không trúng của QB. **[Tự quyết]**
- Bắt được và pull flag nằm chung một luồng khi ghi người bắt, người chạy, nên mức Cơ bản và Đầy đủ không có nút Pull flag
  riêng.
- **Đổi bóng** dùng khi hết lượt tấn công. Nút Khác còn có Đổi QB, Timeout từng đội, Sang hiệp sau, Kết thúc trận.
- **Chỉnh điểm** dành cho tình huống luật hiếm mà app không có nút riêng. **[Tự quyết]**

### Sửa sai

- **Hoàn tác** luôn ở cuối màn, bỏ play gần nhất, bấm nhiều lần được.
- Chạm vào tỉ số để mở **danh sách play** của trận. Với bất kỳ play nào: đổi cầu thủ, đổi loại play hoặc số điểm, xóa, hoặc
  **chèn play bị sót** vào đúng chỗ và đúng hiệp. Mọi bảng tự tính lại. **[Tự quyết]**
- Sửa play cũ không tự đổi đội đang tấn công ở hiện tại. Nếu sai thì bấm Đổi bóng. **[Tự quyết]**

### Đồng hồ

Cài trong giải, đổi được cho từng trận trước khi bắt đầu:

- Số hiệp (1 đến 4, mặc định 2), số phút mỗi hiệp (mặc định 15), phút nghỉ giữa hiệp (mặc định 5).
- Kiểu chạy: liên tục (mặc định); liên tục nhưng dừng theo play ở N phút cuối mỗi trận; dừng sau mỗi play.
- Số timeout mỗi đội mỗi hiệp (mặc định 1).

"Dừng theo play" nghĩa là đồng hồ tự dừng khi tài biên ghi một play, và chạy lại khi chạm vào đồng hồ. Luôn chạy, dừng và
chỉnh giờ bằng tay được. **[Bổ sung 2026-12-24]** ([thiết kế ghi người bắt](2026-12-24-catches-design.md)) Ném trượt không có nút ở mức Chỉ điểm, Gọn và Cơ bản; ra biên không có nút
ở mức Chỉ điểm và Gọn. Những lúc đó tài biên tự chạm đồng hồ để dừng; màn cài đặt nói rõ điều này. Hết giờ thì báo bằng âm
thanh và màu, không tự kết thúc hiệp vì play cuối còn đang diễn ra. Đồng hồ tính theo thời điểm thật nên vẫn đúng sau khi
khóa máy hoặc tải lại trang. App giữ màn hình sáng trong trận nếu trình duyệt cho phép. Hiệp chẵn, bóng thuộc về đội không
tấn công đầu trận. **[Tự quyết]**

### Hết trận

1. Tài biên bấm Kết thúc trận.
2. Màn tổng kết: tỉ số, điểm từng hiệp, stats từng người, số chỗ còn "Chưa rõ ai".
3. Tài chính xem và bấm **Xác nhận kết quả**. Từ lúc này bảng xếp hạng, cặp đấu và ranking mới tính trận đó. **[Đề xuất]**

Vòng tròn được phép hòa. Bán kết, chung kết và tranh hạng 3 thì không: nếu hòa, app mở hiệp phụ không đồng hồ, ghi play
bình thường tới khi có đội hơn điểm rồi mới xác nhận được. Hai đội tự thống nhất cách đá hiệp phụ. **[Tự quyết]**

Sau khi xác nhận, máy của tài biên chỉ còn xem. Muốn sửa thì ban tổ chức sửa trên máy của mình (mục 8).

### Mất mạng và đổi máy

- Play lưu trên máy ngay khi chạm, trước khi gửi. Mất mạng vẫn ghi, hoàn tác, kết thúc và xác nhận được. Có mạng thì tự gửi,
  gửi lại nhiều lần cũng không bị trùng.
- Màn ghi trận luôn cho biết "Đã gửi hết" hay "Còn n play chưa gửi". Trận đã xác nhận mà chưa gửi thì báo rõ, yêu cầu giữ
  trang mở tới khi gửi xong.
- Cần có mạng khi mở link lần đầu. Sau đó mất mạng rồi tải lại trang vẫn vào được trận.
- Mỗi lúc chỉ một máy được ghi. Mở link trên máy khác thì thấy "Máy khác đang ghi", kèm play cuối máy chủ nhận được, và nút
  **Ghi tiếp trên máy này**. Máy cũ chuyển sang chỉ xem khi có mạng lại. Nếu máy cũ còn play chưa gửi, play đó không tự trộn
  vào; máy cũ hiện danh sách để người ghi mới nhập lại. **[Tự quyết]**
- Trình duyệt trong Zalo, Messenger có thể không giữ dữ liệu ổn định, nên khi nhận ra thì app nhắc mở bằng Safari hoặc
  Chrome. Trang đăng nhập ban tổ chức cũng nhắc như vậy vì Google chặn đăng nhập trong các trình duyệt đó. **[Tự quyết]**
- **[Bổ sung 2026-12-24]** Giải bị xóa khi đang ghi: không mất play nào. Máy tài biên báo giải đã bị xóa, vẫn ghi tiếp
  được trên máy, giữ mọi play chưa gửi và tự gửi khi giải được khôi phục. Máy chưa từng mở trận chỉ thấy lời báo và nút
  thử lại.

**[Bổ sung 2026-12-25]** ([sửa giao diện sau bản kiểm tra UI](2026-12-25-ui-fixes-design.md))

- Trận được ban tổ chức nhập kết quả tay thì link tài biên hiện hai đội và tỉ số đã nhập (không cộng từ play), chỉ xem,
  kèm danh sách play nếu có; play chưa gửi từ máy đó vẫn liệt kê ở trên cùng. Máy chưa tải được tỉ số thì báo "Trận đã đóng".
  Nút **Kiểm tra lại** dùng sau khi ban tổ chức bỏ kết quả; app không tự kiểm tra lại, vì như thế là tự giành quyền ghi.
- Hết giờ thì đồng hồ nền vàng chữ đen (vẫn có tiếng bíp và số 0:00). Đỏ chỉ dùng cho lỗi và xóa.

## 8. Ban tổ chức trong ngày thi đấu

Màn chính của giải là danh sách trận theo lượt: sân, giờ, trạng thái, tỉ số đang chạy. Mỗi trận có:

- **Mã QR và link cho tài biên**, mở lại xem bất kỳ lúc nào. Tạo link mới thì link cũ hết hiệu lực.
- **Nhập kết quả tay:** gõ tỉ số cho trận không ai ghi bằng app, đội bỏ trận, hoặc máy ghi hỏng giữa chừng. Trận được tính vào
  bảng xếp hạng theo tỉ số này và đánh dấu thiếu stats. Play đã lên máy chủ trước đó vẫn tính vào ranking cầu thủ. Từ lúc này
  máy ghi cũ không gửi thêm được; play còn kẹt thì hiện trên máy đó. **[Tự quyết]**
- **Sửa trận đã xong:** ban tổ chức sửa danh sách play như ở mục 7, rồi bấm Lưu. Trận vẫn là đã xong, không cần tài chính xác nhận
  lại, và các bảng giữ số cũ tới lúc Lưu nên cặp chung kết không bị trống giữa chừng. **[Tự quyết]**

**[Bổ sung 2026-12-24]** Trang chủ chỉ liệt kê giải đang dùng; bên dưới có hai mục gập **Lưu trữ** và **Đã xóa**. Cuối
trang giải có **Lưu trữ** (khi giải đã xong) và **Xóa giải**; giải chưa tạo lịch xóa được ở bước **Xem lại**. Cả hai việc
đều hỏi lại trước khi làm; xóa giải chưa xong thì cảnh báo mạnh hơn, nhất là khi có trận đang được ghi. Trang giải đã lưu
trữ có **Bỏ lưu trữ**, đã xóa có **Khôi phục**.

**[Bổ sung 2026-12-25]** ([sửa UX trước ngày giải](2026-12-25-ux-fixes-design.md))

- **Nhập kết quả tay:** trận chưa đá thì hai ô trống, thiếu một ô thì không lưu. Lúc nào cũng hỏi lại, nêu tên đội và tỉ số.
- Tab **Chia sẻ** có link tài biên của mọi trận chưa xong, mỗi trận có **Chép** và **Gửi** (bảng chia sẻ của điện thoại, khi
  trình duyệt hỗ trợ). Thẻ có mã QR cũng có **Gửi link**.
- Với giải đang dùng, **Xóa giải** nằm trong mục gập **Cài đặt giải**. Giải đã lưu trữ giữ nút ở cuối trang.

**[Bổ sung 2026-12-25]** ([sửa giao diện sau bản kiểm tra UI](2026-12-25-ui-fixes-design.md))

- Câu hỏi xóa giải, xóa play và xóa cầu thủ có nút đỏ ghi đúng việc sẽ làm (**Xóa giải**, **Xóa play**, **Xóa cầu thủ**).
  Các câu hỏi khác giữ nút đen **Đồng ý**.

Trạng thái trận: chưa bắt đầu → đang đá → chờ xác nhận → đã xong. Trong lúc chờ xác nhận, tài biên vẫn quay lại ghi tiếp được.

## 9. Xếp hạng và vòng sau

Vòng tròn: mặc định thắng 3, hòa 1, thua 0, **sửa được trong cài đặt giải. [Bạn]** Đổi giữa giải thì bảng tính lại ngay; nếu
đổi làm khác cặp đấu thì theo quy tắc sửa trận cũ ở cuối mục này. Bằng điểm thì xét lần lượt: **[Đề xuất]**

1. Đối đầu. Với từ 3 đội bằng nhau, tính điểm trong các trận giữa những đội đó.
2. Hiệu số.
3. Tổng điểm ghi được.

Khi một tiêu chí tách được một phần nhóm, các đội còn bằng nhau được xét lại từ tiêu chí 1. Nếu vẫn bằng, ban tổ chức tự
chọn thứ tự (ví dụ tung đồng xu), và app chưa điền cặp chung kết nếu thứ tự đó ảnh hưởng tới cặp đấu.

Bảng hiện: hạng, đội, số trận, thắng, hòa, thua, điểm ghi, điểm thua, hiệu số, điểm xếp hạng. Trên màn hẹp giữ hạng, đội,
thắng-hòa-thua, hiệu số, điểm.

**Vòng tròn + chung kết:** đủ 6 trận xác nhận thì hạng 1 gặp hạng 2, hạng 3 gặp hạng 4 nếu bật tranh hạng 3.
**Bán kết + chung kết:** hai đội thắng vào chung kết, hai đội thua đá tranh hạng 3 nếu bật.

Sửa một trận cũ làm đổi cặp đấu: nếu trận sau chưa bắt đầu thì app cập nhật cặp; nếu đã bắt đầu thì giữ nguyên và cảnh báo
ban tổ chức. **[Tự quyết]**

Hạng chung cuộc lấy theo chung kết và tranh hạng 3; đội không đá trận nào trong đó xếp theo vòng tròn. Bán kết không có
tranh hạng 3 thì hai đội thua đồng hạng 3.

## 10. Ranking cầu thủ

Chỉ trong từng giải. **[Bạn]** Tính từ các trận đã xác nhận, gồm cả bán kết và chung kết. Các bảng: **[Đề xuất]**

- TD ném
- TD ghi được (bắt, chạy và phòng thủ, có ghi rõ từng loại)
- Bắt bóng, tính cả cú bắt TD, không tính extra point; chỉ cộng từ trận có ghi người bắt **[Bổ sung 2026-12-24]** ([thiết kế ghi người bắt](2026-12-24-catches-design.md))
- Tổng điểm: TD, extra point, safety
- Flag pull
- Interception
- Sack
- MVP

Bảng của loại stats mà giải tắt thì không hiện. **[Bổ sung 2026-12-24]** ([thiết kế ghi người bắt](2026-12-24-catches-design.md)) Trang cầu thủ và thống kê từng trận hiện số lần
bắt, chạy. Tỉ lệ ném trúng của QB chỉ tính từ các trận có ghi Ném trượt, nếu không sẽ luôn là 100%. Số lần phá bóng nằm
trong trang từng cầu thủ, không có bảng riêng. Điểm MVP không cộng cho bắt bóng. **[Tự quyết]**

**Điểm MVP** mặc định, sửa được trong cài đặt giải: **[Tự quyết các hệ số]**

| TD ném | TD ghi | Extra point, safety | Interception | Sack | Flag pull | Phá bóng |
|---|---|---|---|---|---|---|
| 4 | 6 | bằng số điểm | 4 | 2 | 1 | 1 |

**Trận thiếu stats:** khi có trận ghi mức thấp hơn hoặc nhập tay, bảng liên quan ghi rõ trận nào thiếu, và hiện thêm số
trung bình trên mỗi trận có ghi loại đó của đội. **[Đề xuất]** Không điểm danh nên trung bình tính theo số trận của đội, và
app nói rõ điều này. **[Tự quyết]** Mặc định sắp theo tổng. Bằng nhau thì đồng hạng.

Play "Chưa rõ ai" vẫn tính cho đội, không vào ranking.

**[Bổ sung 2026-12-25]** ([sửa giao diện sau bản kiểm tra UI](2026-12-25-ui-fixes-design.md))

- Thứ tự bảng: Bắt bóng, Flag pull, TD ghi được, TD ném, Tổng điểm, Interception, Sack, MVP.
- Mỗi bảng hiện những người từ hạng 3 trở lên, tối đa 5 dòng; nếu cắt giữa nhóm đồng hạng thì ghi còn bao nhiêu người cùng
  hạng. **Xem tất cả** mở cả bảng.
- Trận thiếu stats ở mọi bảng ghi một lần ở đầu trang; mỗi bảng chỉ ghi trận thiếu riêng.

## 11. Trang chỉ xem

Một link cho cả giải, bốn mục: **Lịch** (mặc định, trận đang đá lên đầu), **Xếp hạng**, **Cầu thủ**, **Đội**. Chạm vào trận để
xem tỉ số, box score và danh sách play. Khi có trận đang đá, trang tự cập nhật trong khoảng 10 giây. Khi trận chưa xác
nhận, tỉ số ghi rõ "chưa xác nhận". **[Tự quyết]**

**[Bổ sung 2026-12-24]** Giải đã lưu trữ thì link xem vẫn như cũ. Giải đã xóa thì link báo "Không tìm thấy giải"; khôi
phục xong dùng lại đúng link đó.

**[Bổ sung 2026-12-25]** ([sửa giao diện sau bản kiểm tra UI](2026-12-25-ui-fixes-design.md))

Thẻ trận ở cả ban tổ chức và trang chỉ xem: chưa đá và chờ xác nhận nền trắng viền mảnh (chờ xác nhận có nhãn vàng), đang đá
viền xanh dày và nhãn xanh, đã xong nền xám. Chỉ trận đã xong mới làm nhạt đội thua; hòa thì hai đội đậm như nhau. Ô chưa có
đội có vạch viền đứt, không tô màu.

## 12. Công nghệ và kiểm thử

Theo bộ đã chạy tốt ở Flagbook: Vite, React, TypeScript strict, Tailwind, Dexie cho dữ liệu trên máy, PWA; API trên Vercel,
Neon Postgres qua Drizzle, Better Auth với Google; Vitest, PGlite, Playwright. Repo, project Vercel, database Neon và Google
OAuth client đều mới. Người dùng tự tạo các tài khoản và khóa này khi tới bước deploy.

**Phải có trước khi coi là xong**

- Test logic: xếp lịch, xếp hạng (gồm 3 đội bằng điểm), điền cặp, tính stats, hoàn tác và sửa play, đồng hồ sau khi tải lại.
- Test cả luồng trên Chromium và WebKit cỡ điện thoại: tạo giải 4 đội → 6 trận vòng tròn trên 2 sân song song → chung kết →
  đúng vô địch và đúng ranking.
- Test mất mạng giữa trận, tải lại trang khi mất mạng, gửi lại, đổi máy ghi.
- Một buổi chạy thử với điện thoại thật và người sẽ làm tài biên, trước ngày giải.

## 13. Nếu thời gian gấp

Cắt lần lượt từ trên xuống:

1. Bật tắt từng loại stats (vẫn còn ba mức)
2. Thể thức bán kết + chung kết
3. Mức Đầy đủ
4. Bảng MVP
5. Kiểu đồng hồ dừng theo play

Không cắt: vòng tròn + chung kết, mức Chỉ điểm và Cơ bản, ghi khi mất mạng, hoàn tác và sửa play, nhập kết quả tay, trang chỉ
xem.

## 14. Để người xây tự quyết

- Cấu trúc bảng, API, cách đánh số và gửi play, cách tạo và kiểm tra link tài biên.
- Bố cục chi tiết các màn ngoài màn ghi trận. Màu, chữ và cỡ nút lấy theo tinh thần của mockup.
- Thư viện tạo QR, cách phát âm thanh hết giờ.
- Nhịp cập nhật chính xác của trang chỉ xem, miễn không quá 15 giây khi có trận đang đá.
