(function () {
    // Читаем настройки из атрибутов тега <script>, если они переданы
    const scriptTag = document.currentScript;
    const CONFIG = {
        waveColor: scriptTag?.getAttribute("data-color") || "#00f2fe",
        waveGlow: scriptTag?.getAttribute("data-glow") || "#4facfe",
        particleColor: scriptTag?.getAttribute("data-particle-color") || "#ffffff",
        particleCount: parseInt(scriptTag?.getAttribute("data-particles") || "60", 10),
        gravity: 0.35,
    };

    let canvas, ctx, width, height;
    let audioCtx, analyser, dataArray;
    const connectedElements = new WeakMap();
    const particles = [];

    // Создаём фоновый Canvas
    function initCanvas() {
        canvas = document.createElement("canvas");
        canvas.id = "audio-wave-bg-canvas";
        Object.assign(canvas.style, {
            position: "fixed",
            top: "0",
            left: "0",
            width: "100vw",
            height: "100vh",
            zIndex: "-1",
            pointerEvents: "none",
        });

        document.body.prepend(canvas);
        ctx = canvas.getContext("2d");
        resize();
        window.addEventListener("resize", resize);
        initParticles();
        animate();
    }

    function resize() {
        width = canvas.width = window.innerWidth;
        height = canvas.height = window.innerHeight;
    }

    // Инициализация частиц
    function initParticles() {
        particles.length = 0;
        for (let i = 0; i < CONFIG.particleCount; i++) {
            particles.push({
                x: Math.random() * width,
                y: Math.random() * (height * 0.5),
                vx: (Math.random() - 0.5) * 1.2,
                vy: 0,
                radius: Math.random() * 3 + 2,
            });
        }
    }

    // Подключение Web Audio API к <audio> элементу
    function connectAudio(mediaEl) {
        if (!audioCtx) {
            const AudioContext = window.AudioContext || window.webkitAudioContext;
            audioCtx = new AudioContext();
            analyser = audioCtx.createAnalyser();
            analyser.fftSize = 256; // 128 частотных полос
            analyser.smoothingTimeConstant = 0.8;
            dataArray = new Uint8Array(analyser.frequencyBinCount);
            analyser.connect(audioCtx.destination);
        }

        if (audioCtx.state === "suspended") {
            audioCtx.resume();
        }

        // Подключаем каждый элемент только один раз
        if (!connectedElements.has(mediaEl)) {
            try {
                const source = audioCtx.createMediaElementSource(mediaEl);
                source.connect(analyser);
                connectedElements.set(mediaEl, source);
            } catch (err) {
                console.warn("[AudioWaveBG] Не удалось подключиться к аудио:", err);
            }
        }
    }

    // Глобально ловим старт воспроизведения любого <audio> на странице
    document.addEventListener(
        "play",
        (e) => {
            if (e.target && e.target.tagName === "AUDIO") {
                connectAudio(e.target);
            }
        },
        true
    );

    // Вычисляем высоту волны в конкретной точке X
    function getWaveY(x, baseLine, maxAmp) {
        if (!analyser || !dataArray) return baseLine;
        const ratio = x / width;
        // Берём первые 70% спектра (там основная энергия и басы)
        const index = Math.min(
            Math.floor(ratio * (dataArray.length * 0.7)),
            dataArray.length - 1
        );
        const energy = dataArray[index] / 255;
        return baseLine - energy * maxAmp;
    }

    // Основной цикл отрисовки
    function animate() {
        requestAnimationFrame(animate);
        ctx.clearRect(0, 0, width, height);

        if (analyser && dataArray) {
            analyser.getByteFrequencyData(dataArray);
        }

        const baseLine = height * 0.72;
        const maxAmp = height * 0.35;
        const segments = 64;
        const step = width / segments;

        // 1. Рисуем звуковую волну
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(0, height);

        let prevX = 0;
        let prevY = getWaveY(0, baseLine, maxAmp);
        ctx.lineTo(prevX, prevY);

        for (let i = 1; i <= segments; i++) {
            const currX = i * step;
            const currY = getWaveY(currX, baseLine, maxAmp);
            const midX = (prevX + currX) / 2;
            const midY = (prevY + currY) / 2;
            ctx.quadraticCurveTo(prevX, prevY, midX, midY);
            prevX = currX;
            prevY = currY;
        }

        ctx.lineTo(width, prevY);
        ctx.lineTo(width, height);
        ctx.closePath();

        // Градиентная заливка под волной
        const gradient = ctx.createLinearGradient(0, baseLine - maxAmp, 0, height);
        gradient.addColorStop(0, CONFIG.waveColor + "55");
        gradient.addColorStop(1, "transparent");
        ctx.fillStyle = gradient;
        ctx.fill();

        // Светящаяся линия самой волны
        ctx.lineWidth = 3;
        ctx.strokeStyle = CONFIG.waveColor;
        ctx.shadowColor = CONFIG.waveGlow;
        ctx.shadowBlur = 15;
        ctx.stroke();
        ctx.restore();

        // 2. Физика и отрисовка частиц
        ctx.save();
        ctx.fillStyle = CONFIG.particleColor;
        ctx.shadowColor = CONFIG.waveColor;
        ctx.shadowBlur = 8;

        for (const p of particles) {
            p.vy += CONFIG.gravity;
            p.x += p.vx;
            p.y += p.vy;

            // Зацикливаем движение по горизонтали
            if (p.x < 0) p.x = width;
            if (p.x > width) p.x = 0;

            const waveY = getWaveY(p.x, baseLine, maxAmp);

            // Столкновение и отскок от волны
            if (p.y + p.radius >= waveY) {
                p.y = waveY - p.radius;

                // Чем выше всплеск волны в этой точке, тем сильнее подбрасывает частицу
                const energy = Math.max(0, (baseLine - waveY) / maxAmp);
                const bounce = energy * 16 + 1.5;
                p.vy = -Math.min(Math.max(Math.abs(p.vy) * 0.45, bounce), 18);
            }

            ctx.beginPath();
            ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.restore();
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", initCanvas);
    } else {
        initCanvas();
    }
})();
