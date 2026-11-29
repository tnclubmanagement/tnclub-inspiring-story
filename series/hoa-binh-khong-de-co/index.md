---
layout: page
title: "Hòa bình không dễ có"
subtitle: "Những câu chuyện về chiến tranh, chia cắt và hành trình trở lại đời thường"
permalink: /series/hoa-binh-khong-de-co/
---

<div class="series-page">
  {% assign series_posts = site.pages | where: "series", "Hòa bình không dễ có" | sort: "series_order" %}
  <section class="series-hero" aria-labelledby="series-title">
    <div class="series-hero-copy">
      <p class="series-landing-kicker">Chuyên đề lịch sử · {{ series_posts.size }} phần</p>
      <h1 id="series-title"><span class="series-hero-title-line">Hòa bình</span><br><em>không dễ có.</em></h1>
      <p class="series-landing-intro">
        Một con đường được nối lại sau trận bom. Một cây cầu nhìn thấy bờ bên
        kia mà không thể bước qua. Một người đã trở về, nhưng vẫn đi tìm đồng đội.
        Lịch sử chiến tranh còn ở trong những điều như thế — gần với một đời
        người hơn những mũi tên trên bản đồ.
      </p>
      <a class="series-hero-button" href="#series-reading-list">Bắt đầu đọc <span aria-hidden="true">→</span></a>
    </div>
    <div class="series-hero-aside" aria-label="Thông điệp của chuyên đề">
      <span class="series-hero-line" aria-hidden="true"></span>
      <p>“Phía sau mỗi con số là một cái tên, một gia đình và một cuộc đời.”</p>
      <span class="series-hero-caption">Ghi nhớ để biết trân trọng hòa bình</span>
    </div>
    <img
      class="series-hero-image"
      src="{{ '/assets/img/series-peace.jpg' | relative_url }}"
      alt="Minh họa hành trình từ ký ức chiến tranh đến những ngày hòa bình"
      loading="lazy">
  </section>

  <section class="series-introduction" aria-labelledby="series-introduction-title">
    <h2 id="series-introduction-title">Để những ngày bình yên không trở thành điều hiển nhiên</h2>
    <p>
      Với người sinh ra sau chiến tranh, hòa bình thường bắt đầu bằng những điều
      rất đỗi bình thường: được đến trường, được trở về nhà, được biết người thân
      đang ở đâu. Nhưng đã có những thế hệ không được sống trọn những điều ấy.
      Tuổi trẻ của họ đi qua đường hành quân, hầm trú ẩn, những năm chia cắt và
      những cuộc chờ đợi không biết ngày kết thúc.
    </p>
    <p>
      <em>Hòa bình không dễ có</em> trở lại một số địa danh và số phận trong lịch
      sử Việt Nam: từ Tây Tiến, Điện Biên Phủ đến Đồng Lộc, Củ Chi, Huế, Hà Nội
      và Quảng Trị; từ đôi bờ Hiền Lương đến những cuộc chiến bảo vệ biên giới.
      Có bài nhìn vào một chiến dịch, có bài dừng ở công việc giữ đường, cứu
      thương, tìm kiếm người mất tích hay xây dựng lại cuộc sống.
    </p>
    <p>
      Chuyên đề không thay thế một bộ sử chiến tranh, cũng không coi những câu
      chuyện được chọn là toàn bộ ký ức của đất nước. Những sự kiện cần được đặt
      trong bối cảnh; lời kể cần có nguồn; những mất mát khác nhau cần được lắng
      nghe mà không biến thành cuộc so sánh nỗi đau. Bài bổ sung về các lực lượng
      đồng minh của Mỹ mở thêm góc nhìn về quy mô quốc tế của cuộc chiến.
    </p>
    <p>
      Chúng ta nhớ lòng can đảm, nhưng không cần làm chiến tranh trở nên đẹp.
      Chúng ta biết ơn người đã khuất, đồng thời quan tâm đến người đang sống:
      những gia đình còn tìm tin, những cựu binh cần được chăm sóc, những cộng
      đồng vẫn phải đi qua hậu quả bom đạn. Đọc lại quá khứ là để hiểu hơn trách
      nhiệm với hiện tại — để một cuộc đời bình thường được tiếp tục bình thường.
    </p>
  </section>

  <section class="series-video" aria-labelledby="series-video-title">
    <p class="series-landing-kicker">Tư liệu liên quan</p>
    <h2 id="series-video-title">Hòa bình không dễ có</h2>
    <div class="gallery-video">
      <iframe
        src="https://www.youtube-nocookie.com/embed/4cSTibyaG8A"
        title="Video về chuyên đề Hòa bình không dễ có"
        loading="lazy"
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
        allowfullscreen></iframe>
    </div>
  </section>

  <section id="series-reading-list" class="series-reading-list" aria-labelledby="series-reading-title">
    <div class="series-section-heading">
      <div>
        <p class="series-landing-kicker">Mục lục</p>
        <h2 id="series-reading-title">{{ series_posts.size }} góc nhìn về chiến tranh và hòa bình</h2>
      </div>
      <p>Có thể đọc từng bài riêng lẻ. Thứ tự dưới đây là hành trình theo chủ đề, không phải niên biểu; phần 12 là bài đọc bổ sung.</p>
    </div>
    <ol class="series-post-list">
      {% for post in series_posts %}
      <li class="series-post-item">
        <a class="series-post-card" href="{{ post.url | relative_url }}">
          <span class="series-post-number">{{ post.series_order | prepend: "0" | slice: -2, 2 }}</span>
          <span class="series-post-content">
            <span class="series-post-label">Phần {{ post.series_order }}</span>
            <strong>{{ post.title | split: "] : " | last }}</strong>
            {% if post.subtitle %}<span class="series-post-subtitle">{{ post.subtitle }}</span>{% endif %}
          </span>
          <span class="series-post-arrow" aria-hidden="true">↗</span>
        </a>
      </li>
      {% endfor %}
    </ol>
  </section>

  <footer class="series-landing-footer">
    <span aria-hidden="true">—</span>
    <p>Viết về chiến tranh để hiểu hơn giá trị của những ngày bình yên.</p>
    <span aria-hidden="true">—</span>
  </footer>
</div>
