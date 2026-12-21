(function () {
    const scriptTag = document.currentScript;
    const CONFIG = {
        // Оставь пустым для прозрачного фона, или укажи цвет (например, "#05050a" как на референсе)
        bg: scriptTag?.getAttribute("data-bg") || "",
        // Позиция волны по вертикали (0.5 — по центру экрана, 0.72 — внизу)
        yOffset: parseFloat(scriptTag?.getAttribute("data-y") || "0.55"),
        // Плотность точек (1 = стандарт, 0.7 = легче для слабых ПК, 1.3 = гуще)
        density: parseFloat(scriptTag?.getAttribute("data-density") || "1"),
        // Чувствительность к музыке
        sensitivity: parseFloat(scriptTag?.getAttribute("data-sensitivity") || "1.3"),
    };

    let canvas, ctx, width, height, dpr;
    let audioCtx, analyser, rawData, smoothData;
    const connectedElements = new WeakMap();
    let time = 0;

    // Палитра градиента (розовый/маджента -> фиолетовый -> синий -> мятно-бирюзовый)
    const PALETTE = [
        [230, 35, 190],  // Magenta
        [120, 60, 255],  // Violet
        [55, 105, 255],  // Electric Blue
        [85, 235, 200],  // Mint / Cyan
    ];

    function lerpColor(t) {
        const clamped = Math.max(0, Math.min(1, t));
        const scaled = clamped * (PALETTE.length - 1);
        const idx = Math.floor(scaled);
        const frac = scaled - idx;
        const c1 = PALETTE[idx];
        const c2 = PALETTE[Math.min(idx + 1, PALETTE.length - 1)];
        return [
            (c1[0] + (c2[0] - c1[0]) * frac) | 0,
            (c1[1] + (c2[1] - c1[1]) * frac) | 0,
            (c1[2] + (c2[2] - c1[2]) * frac) | 0,
        ];
    }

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
        animate();
    }

    function resize() {
        dpr = Math.min(window.devicePixelRatio || 1, 2);
        width = window.innerWidth;
        height = window.innerHeight;
        canvas.width = width * dpr;
        canvas.height = height * dpr;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function connectAudio(mediaEl) {
        if (!audioCtx) {
            const AudioContext = window.AudioContext || window.webkitAudioContext;
            audioCtx = new AudioContext();
            analyser = audioCtx.createAnalyser();
            analyser.fftSize = 256;
            analyser.smoothingTimeConstant = 0.82;
            rawData = new Uint8Array(analyser.frequencyBinCount);
            smoothData = new Float32Array(analyser.frequencyBinCount);
            analyser.connect(audioCtx.destination);
        }

        if (audioCtx.state === "suspended") {
            audioCtx.resume();
        }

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

    document.addEventListener(
        "play",
        (e) => {
            if (e.target && (e.target.tagName === "AUDIO" || e.target.tagName === "VIDEO")) {
                connectAudio(e.target);
            }
        },
        true
    );

    // Получаем плавное значение энергии спектра для позиции u (от 0 до 1)
    function sampleFreq(u) {
        if (!smoothData) return 0;
        // Используем нижние и средние частоты (первые 55% спектра)
        const maxBin = Math.floor(smoothData.length * 0.55);
        const pos = u * (maxBin - 1);
        const i0 = Math.floor(pos);
        const i1 = Math.min(i0 + 1, maxBin - 1);
        const frac = pos - i0;
        return smoothData[i0] * (1 - frac) + smoothData[i1] * frac;
    }

    // Отрисовка одной 3D-ленты из точек
    function drawRibbon(opts, bass) {
        const {
            cols,
            rows,
            phaseShift,
            freqScale,
            depthSpan,
            ampBase,
            colorShift,
            invertWave,
        } = opts;

        const fov = 680;
        const centerX = width * 0.5;
        const centerY = height * CONFIG.yOffset;
        const worldWidth = Math.max(width * 1.45, 1100);
        const isDarkBg = Boolean(CONFIG.bg);

        for (let r = 0; r < rows; r++) {
            // v от -1 до 1 (поперёк ширины ленты)
            const v = (r / (rows - 1)) * 2 - 1;
            const edgeFade = 1 - Math.pow(Math.abs(v), 1.8) * 0.72;

            for (let c = 0; c < cols; c++) {
                // u от 0 до 1 (слева направо)
                const u = c / (cols - 1);
                const worldX = (u - 0.5) * worldWidth;

                // Зеркальная или прямая привязка к частотам
                const freq = sampleFreq(invertWave ? 1 - u : u);

                // Плавная 3D-геометрия скрученной шёлковой ленты
                const waveAngle = u * Math.PI * freqScale + time + phaseShift;
                const twist = v * 2.1;

                const baseY =
                    Math.sin(waveAngle + twist * 0.65) * (ampBase + bass * 55 * CONFIG.sensitivity) +
                    Math.cos(waveAngle * 0.55 - twist * 1.15 + time * 0.4) * (ampBase * 0.65);

                // Всплеск от конкретной частоты в этой точке
                const audioLift =
                    (invertWave ? 1 : -1) *
                    freq *
                    135 *
                    CONFIG.sensitivity *
                    Math.cos(v * Math.PI * 0.45);

                const worldY = baseY + audioLift;

                // Глубина Z для объёмных перегибов ленты
                const worldZ =
                    v * depthSpan +
                    Math.cos(waveAngle + twist * 0.8) * 95 +
                    Math.sin(u * Math.PI * 2 - time * 0.6) * 45;

                const perspective = fov / (fov + worldZ + 320);
                if (perspective <= 0.05) continue;

                const screenX = centerX + worldX * perspective;
                const screenY = centerY + worldY * perspective;

                if (screenX < -10 || screenX > width + 10 || screenY < -10 || screenY > height + 10) {
                    continue;
                }

                // Цвет зависит от позиции, изгиба и силы звука
                const colorPos =
                    (Math.sin(waveAngle * 0.5 + v * 1.2 + colorShift) * 0.5 + 0.5) * 0.8 +
                    freq * 0.25;
                const [red, green, blue] = lerpColor(colorPos);

                // Яркость и размер точки зависят от глубины и всплеска музыки
                const alpha = Math.min(
                    1,
                    edgeFade * perspective * (isDarkBg ? 0.92 : 0.85) + freq * 0.35
                );
                const radius = Math.max(0.7, (1.25 + freq * 1.3) * perspective);

                ctx.fillStyle = `rgba(${red}, ${green}, ${blue}, ${alpha.toFixed(3)})`;
                ctx.fillRect(screenX - radius * 0.5, screenY - radius * 0.5, radius * 1.6, radius * 1.6);
            }
        }
    }

    function animate() {
        requestAnimationFrame(animate);

        let bass = 0;
        if (analyser && rawData) {
            analyser.getByteFrequencyData(rawData);
            for (let i = 0; i < rawData.length; i++) {
                const target = rawData[i] / 255;
                smoothData[i] += (target - smoothData[i]) * 0.22;
            }
            // Средний уровень басов (первые 10 полос)
            for (let i = 0; i < 10; i++) bass += smoothData[i];
            bass /= 10;
        }

        // Скорость течения волны слегка ускоряется под бит
        time += 0.012 + bass * 0.025;

        ctx.globalCompositeOperation = "source-over";
        if (CONFIG.bg) {
            ctx.fillStyle = CONFIG.bg;
            ctx.fillRect(0, 0, width, height);
            // Режим свечения при наложении точек на тёмном фоне
            ctx.globalCompositeOperation = "lighter";
        } else {
            ctx.clearRect(0, 0, width, height);
        }

        const d = CONFIG.density;

        // 1-я основная переливающаяся 3D-лента
        drawRibbon(
            {
                cols: Math.round(105 * d),
                rows: Math.round(28 * d),
                phaseShift: 0,
                freqScale: 2.3,
                depthSpan: 220,
                ampBase: height * 0.13,
                colorShift: 0,
                invertWave: false,
            },
            bass
        );

        // 2-я встречная лента для объёмного переплетения
        drawRibbon(
            {
                cols: Math.round(85 * d),
                rows: Math.round(20 * d),
                phaseShift: 2.2,
                freqScale: 1.85,
                depthSpan: 270,
                ampBase: height * 0.15,
                colorShift: 1.9,
                invertWave: true,
            },
            bass
        );
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", initCanvas);
    } else {
        initCanvas();
    }
})();