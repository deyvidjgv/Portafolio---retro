// ===== Fondo nocturno =====
const bgHost = document.getElementById('bg-host');
mountNocturneBG(bgHost, { intensity: 4, mode: 'both', seedsPerClick: 2, seedsFade: true, sound: true });

// ===== HUD: ambiente activo + sonido =====
// El audio arranca activado; los navegadores igual exigen una interacción
// del usuario (el primer click en la página) antes de reproducir sonido real.
const hudLabel = document.getElementById('hudLabel');
const hudSound = document.getElementById('hudSound');
let soundOn = true;

bgHost.addEventListener('ambient-change', e => {
  const { index, name } = e.detail;
  hudLabel.textContent = '0' + index + ' · ' + name;
});

hudSound.addEventListener('click', () => {
  soundOn = !soundOn;
  window.__nocturneBG.setSound(soundOn);
  hudSound.textContent = soundOn ? 'sonido on' : 'sonido off';
});

// ===== Menú móvil =====
const navToggle = document.getElementById('navToggle');
const mainNav = document.getElementById('mainNav');

navToggle.addEventListener('click', () => {
  const isOpen = mainNav.classList.toggle('open');
  navToggle.classList.toggle('open', isOpen);
  navToggle.setAttribute('aria-expanded', isOpen);
});

mainNav.querySelectorAll('.nav-link').forEach(link => {
  link.addEventListener('click', () => {
    mainNav.classList.remove('open');
    navToggle.classList.remove('open');
    navToggle.setAttribute('aria-expanded', 'false');
  });
});

// ===== Nav activo por scroll =====
const navLinks = Array.from(document.querySelectorAll('.nav-link'));
const sections = document.querySelectorAll('main section[id]');

const navObserver = new IntersectionObserver(entries => {
  const visible = entries.filter(entry => entry.isIntersecting);
  if (!visible.length) return;
  const top = visible.reduce((a, b) => (b.intersectionRatio > a.intersectionRatio ? b : a));
  const id = top.target.getAttribute('id');
  navLinks.forEach(link => link.classList.toggle('active', link.getAttribute('href') === `#${id}`));
}, { threshold: [0.35, 0.6] });

sections.forEach(section => navObserver.observe(section));

// ===== Efecto de escritura en la bio =====
const bioText = 'Estudiante de Desarrollo de Software apasionado por la programación y el diseño web. Enfocado en crear soluciones web escalables, intuitivas y con experiencias visuales de alta calidad.';
const bioEl = document.getElementById('typedBio');
let i = 0;

function typeBio() {
  if (i <= bioText.length) {
    bioEl.textContent = bioText.slice(0, i);
    i++;
    setTimeout(typeBio, 24);
  } else {
    const cursor = document.createElement('span');
    cursor.className = 'cursor-blink';
    bioEl.appendChild(cursor);
  }
}

if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
  bioEl.textContent = bioText;
} else {
  typeBio();
}

// ===== Skills: enciende la neurona de entrada en el fondo =====
document.querySelectorAll('.skill-row').forEach(row => {
  const idx = Number(row.dataset.skillIndex);
  const focus = () => window.__nocturneBG && window.__nocturneBG.setFocus(idx);
  const blur = () => window.__nocturneBG && window.__nocturneBG.clearFocus();
  row.addEventListener('mouseenter', focus);
  row.addEventListener('focus', focus);
  row.addEventListener('mouseleave', blur);
  row.addEventListener('blur', blur);
  row.addEventListener('click', () => {
    focus();
    window.__nocturneBG && window.__nocturneBG.blip();
  });
});
