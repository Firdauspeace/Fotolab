#!/bin/bash
cd "$(dirname "$0")"
if ! command -v node >/dev/null; then echo "Node.js belum dipasang. Pasang dari https://nodejs.org (LTS)."; open https://nodejs.org; read -p "Tekan Enter untuk tutup"; exit 1; fi
echo "FotoLab sedang jalan. Jangan tutup tetingkap ni selagi guna app."
(sleep 1; open http://localhost:5173) &
node server.js
