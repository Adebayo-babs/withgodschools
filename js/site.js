/* =====================================================
   WITH GOD Schools — Public Site Interactions
   Hero image carousel + gallery lightbox. No dependencies.
   ===================================================== */

const Site = (() => {
  let slideIndex = 0;
  let slideCount = 0;
  let autoTimer = null;

  function initCarousel() {
    const track = document.getElementById('hero-carousel-track');
    if (!track) return;
    slideCount = track.children.length;
    if (slideCount <= 1) return;

    const dotsWrap = document.getElementById('hero-carousel-dots');
    if (dotsWrap) {
      dotsWrap.innerHTML = Array.from({ length: slideCount }, (_, i) =>
        `<button aria-label="Go to slide ${i + 1}" onclick="Site.goToSlide(${i})"></button>`).join('');
    }
    updateSlide();
    startAuto();

    const wrap = document.getElementById('hero-carousel');
    if (wrap) {
      wrap.addEventListener('mouseenter', stopAuto);
      wrap.addEventListener('mouseleave', startAuto);
    }
  }

  function updateSlide() {
    const track = document.getElementById('hero-carousel-track');
    if (!track) return;
    track.style.transform = `translateX(-${slideIndex * 100}%)`;
    document.querySelectorAll('#hero-carousel-dots button').forEach((d, i) => {
      d.classList.toggle('active', i === slideIndex);
    });
  }

  function nextSlide() { slideIndex = (slideIndex + 1) % slideCount; updateSlide(); }
  function prevSlide() { slideIndex = (slideIndex - 1 + slideCount) % slideCount; updateSlide(); }
  function goToSlide(i) { slideIndex = i; updateSlide(); restartAuto(); }

  function startAuto() { autoTimer = setInterval(nextSlide, 5000); }
  function stopAuto() { clearInterval(autoTimer); }
  function restartAuto() { stopAuto(); startAuto(); }

  function openLightbox(src, alt) {
    const lb = document.getElementById('lightbox');
    if (!lb) return;
    document.getElementById('lightbox-img').src = src;
    document.getElementById('lightbox-img').alt = alt || '';
    lb.classList.add('open');
  }
  function closeLightbox() {
    document.getElementById('lightbox')?.classList.remove('open');
  }

  function toggleNav() {
    document.getElementById('nav-primary')?.classList.toggle('open');
  }
  function closeNav() {
    document.getElementById('nav-primary')?.classList.remove('open');
  }

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') { closeLightbox(); closeNav(); }
    if (e.key === 'ArrowRight') nextSlide();
    if (e.key === 'ArrowLeft') prevSlide();
  });
  document.addEventListener('DOMContentLoaded', () => {
    initCarousel();
    // Close the mobile menu after tapping any nav link
    document.querySelectorAll('#nav-primary a').forEach(a => a.addEventListener('click', closeNav));
  });

  return { nextSlide, prevSlide, goToSlide, openLightbox, closeLightbox, toggleNav };
})();
