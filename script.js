const video = document.getElementById('webcam');
const output = document.getElementById('output');
const canvas = document.getElementById('canvas');
const ctx = canvas.getContext('2d');

ctx.imageSmoothingEnabled = true;

tflite.setWasmPath('./libs/');

// ─── Le tue 6 nuove classi personalizzate ───
const CLASSI = [
    "car", 
    "person", 
    "pole", 
    "stump", 
    "tractor", 
    "tree"
];

const LABEL_FONT      = 'bold 15px monospace';
const LABEL_HEIGHT    = 22;
const BOX_COLOR       = '#22c55e';
const SCORE_THRESHOLD = 0.20; 
const IOU_THRESHOLD   = 0.45;
const MAX_DETECTIONS  = 8;

function syncCanvasSize() {
    const rect = canvas.getBoundingClientRect();
    if (canvas.width !== Math.round(rect.width) || canvas.height !== Math.round(rect.height)) {
        canvas.width  = Math.round(rect.width);
        canvas.height = Math.round(rect.height);
    }
}

async function startApp() {
    output.innerText = "Caricamento Modello AgriVision...";
    try {
        const model = await tflite.loadTFLiteModel('./assets/models/best_float32.tflite');
        output.innerText = "Modello caricato. Configurazione flusso video...";

        const stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: 'environment' },
            audio: false
        });

        video.srcObject = stream;
        video.setAttribute('playsinline', true);

        const runTracking = () => {
            output.innerText = "AgriVision Attivo: Scansione in tempo reale";
            predict(model);
        };

        if (video.readyState >= 2) {
            runTracking();
        } else {
            video.addEventListener('loadeddata', runTracking);
        }

        await video.play();

    } catch (err) {
        output.innerHTML = `<span style="color:#ef4444;">Errore Inizializzazione: ${err.message}</span>`;
        console.error("Errore Init:", err);
    }
}

async function predict(model) {
    let input = null;
    try {
        syncCanvasSize();

        input = tf.browser.fromPixels(video)
            .resizeBilinear([640, 640])
            .toFloat()
            .div(255.0)
            .expandDims(0);

        const result = model.predict(input);
        ctx.clearRect(0, 0, canvas.width, canvas.height);

        if (result) {
            let tensorOutput = result.shape ? result : result[Object.keys(result)[0]];
            const shape = tensorOutput.shape;
            const data = await tensorOutput.data();
            
            if (result !== tensorOutput) Object.values(result).forEach(t => t.dispose());
            else result.dispose();

            const candidati = [];
            let topClassId = -1;
            let topScore   = 0;

            const scaleX = canvas.width;
            const scaleY = canvas.height;

            // ─── LOGICA RISOLTA PER I GLITCH VISIVI ───
            if (shape.length === 3 && shape[2] === 6) {
                const numDetections = shape[1]; 
                
                for (let b = 0; b < numDetections; b++) {
                    const baseIdx = b * 6;
                    const score = data[baseIdx + 4];

                    if (score > topScore) {
                        topScore = score;
                        topClassId = Math.round(data[baseIdx + 5]);
                    }

                    if (score > SCORE_THRESHOLD) {
                        const classId = Math.round(data[baseIdx + 5]);
                        
                        let xmin_val = data[baseIdx + 0];
                        let ymin_val = data[baseIdx + 1];
                        let xmax_val = data[baseIdx + 2];
                        let ymax_val = data[baseIdx + 3];

                        // Limitiamo rigidamente i valori tra 0.0 e 1.0 per evitare glitch fuori schermo
                        xmin_val = Math.max(0, Math.min(1, xmin_val));
                        ymin_val = Math.max(0, Math.min(1, ymin_val));
                        xmax_val = Math.max(0, Math.min(1, xmax_val));
                        ymax_val = Math.max(0, Math.min(1, ymax_val));

                        // Calcolo per il Canvas
                        let xmin = xmin_val * scaleX;
                        let ymin = ymin_val * scaleY;
                        let boxW = (xmax_val - xmin_val) * scaleX;
                        let boxH = (ymax_val - ymin_val) * scaleY;

                        candidati.push({ xmin, ymin, width: boxW, height: boxH, score, classId });
                    }
                }
            } 

            // Ordinamento per punteggio
            candidati.sort((a, b) => b.score - a.score);

            // Algoritmo Non-Maximum Suppression (NMS)
            const scelti = [];
            for (const box of candidati) {
                let sovrapposto = false;
                for (const scelto of scelti) {
                    const xA = Math.max(box.xmin, scelto.xmin);
                    const yA = Math.max(box.ymin, scelto.ymin);
                    const xB = Math.min(box.xmin + box.width,  scelto.xmin + scelto.width);
                    const yB = Math.min(box.ymin + box.height, scelto.ymin + scelto.height);

                    const interArea = Math.max(0, xB - xA) * Math.max(0, yB - yA);
                    if (interArea > 0) {
                        const iou = interArea / (box.width * box.height + scelto.width * scelto.height - interArea);
                        if (iou > IOU_THRESHOLD) {
                            sovrapposto = true;
                            break;
                        }
                    }
                }
                if (!sovrapposto) scelti.push(box);
            }

            const topN = scelti.slice(0, MAX_DETECTIONS);

            // Rendering grafico sul Canvas
            ctx.font = LABEL_FONT;
            for (const box of topN) {
                const pct       = Math.round(box.score * 100);
                const etichetta = `${CLASSI[box.classId]} ${pct}%`;
                const labelW    = ctx.measureText(etichetta).width;

                ctx.strokeStyle = BOX_COLOR;
                ctx.lineWidth   = 3;
                ctx.strokeRect(box.xmin, box.ymin, box.width, box.height);

                const labelY = box.ymin > LABEL_HEIGHT ? box.ymin - LABEL_HEIGHT : box.ymin;
                ctx.fillStyle = BOX_COLOR;
                ctx.fillRect(box.xmin, labelY, labelW + 10, LABEL_HEIGHT);

                ctx.fillStyle = '#ffffff';
                ctx.fillText(etichetta, box.xmin + 5, labelY + LABEL_HEIGHT - 5);
            }

            // Aggiornamento interfaccia testuale
            if (topN.length > 0) {
                output.innerHTML = `Rilevati <span style="color:#22c55e;font-weight:bold;">${topN.length}</span> elementi`;
            } else if (topClassId !== -1 && topScore > 0.15) {
                output.innerHTML = `Analisi: Rilevato ${CLASSI[topClassId]} con confidenza bassa (${Math.round(topScore * 100)}%)`;
            } else {
                output.innerHTML = "Scansione AgriVision attiva... Inquadra un elemento";
            }
        }
    } catch (err) {
        output.innerHTML = `<span style="color:#ef4444;">Errore ciclo predizione: ${err.message}</span>`;
        console.error("ERRORE PREDICT:", err);
        if (input) input.dispose();
        return; 
    }

    if (input) input.dispose();
    requestAnimationFrame(() => predict(model));
}

startApp();
