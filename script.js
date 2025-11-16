document.addEventListener('DOMContentLoaded', () => {
    // === URL API & KONSTANTA ===
    const LATEST_QUAKE_URL = 'https://data.bmkg.go.id/DataMKG/TEWS/autogempa.json';
    const RECENT_QUAKES_URL = 'https://data.bmkg.go.id/DataMKG/TEWS/gempaterkini.json';
    const FELT_QUAKES_URL = 'https://data.bmkg.go.id/DataMKG/TEWS/gempadirasakan.json';
    const REFRESH_INTERVAL = 120000; // 2 menit dalam milidetik

    // === INISIALISASI PETA LEAFLET ===
    const map = L.map('map').setView([-2.5489, 118.0149], 5);
    L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>',
        subdomains: 'abcd',
        maxZoom: 20
    }).addTo(map);
    let quakeMarkers = L.layerGroup().addTo(map); // Grup untuk marker agar mudah dibersihkan

    // === INISIALISASI DAY.JS ===
    dayjs.extend(dayjs_plugin_relativeTime);
    dayjs.locale('id');

    // === FUNGSI LOGIKA WARNA & UKURAN ===
    function getMagnitudeStyle(magnitude) {
        const mag = parseFloat(magnitude);
        if (mag < 3.0) return { color: 'var(--mag-low)', size: 4, class: 'mag-low' };
        if (mag < 5.0) return { color: 'var(--mag-medium)', size: 8, class: 'mag-medium' };
        if (mag < 6.0) return { color: 'var(--mag-strong)', size: 12, class: 'mag-strong' };
        return { color: 'var(--mag-severe)', size: 16, class: 'mag-severe' };
    }

    // === FUNGSI PEMBARUAN TAMPILAN (UI) ===
    function displayLatestQuake(quake) {
        const magStyle = getMagnitudeStyle(quake.Magnitude);
        document.getElementById('latest-mag-container').className = `magnitude ${magStyle.class}`;
        document.getElementById('latest-mag').textContent = parseFloat(quake.Magnitude).toFixed(1);
        document.getElementById('latest-wilayah').textContent = quake.Wilayah;
        document.getElementById('latest-datetime').innerHTML = `<i class="ph-fill ph-calendar"></i> ${quake.Tanggal}, ${quake.Jam}`;
        document.getElementById('latest-kedalaman').innerHTML = `<i class="ph-fill ph-arrow-down"></i> ${quake.Kedalaman}`;
        document.getElementById('latest-potensi').innerHTML = `<i class="ph-fill ph-broadcast"></i> ${quake.Potensi}`;
    }

// Membuat daftar gempa (dirasakan atau terkini) di panel kanan
function displayQuakeList(quakes, listId) {
    const listContainer = document.getElementById(listId);
    listContainer.innerHTML = '';
    if (!quakes || quakes.length === 0) {
        listContainer.innerHTML = '<p>Tidak ada data gempa untuk ditampilkan.</p>';
        return;
    }
    quakes.forEach(quake => {
        const magStyle = getMagnitudeStyle(quake.Magnitude);
        const item = document.createElement('div');
        item.className = 'quake-item';
        item.innerHTML = `
            <div class="quake-mag ${magStyle.class}">${parseFloat(quake.Magnitude).toFixed(1)}</div>
            <div class="quake-details">
                <p>${quake.Wilayah}</p>
                <span><i class="ph-fill ph-clock"></i>${dayjs(quake.DateTime).fromNow()} | <i class="ph-fill ph-arrow-down"></i>${quake.Kedalaman}</span>
            </div>`;

        // --- INI BAGIAN YANG DIPERBARUI ---
        item.addEventListener('click', () => {
            // 1. Perbarui panel utama dengan detail gempa yang diklik
            displayLatestQuake(quake);
            
            // 2. Arahkan peta ke lokasi gempa dan buka popup-nya
            const [lat, lon] = quake.Coordinates.split(',');
            map.flyTo([lat, lon], 8);

            // Cari marker yang sesuai dan buka popup-nya
            quakeMarkers.eachLayer(function(layer) {
                const markerLatLng = layer.getLatLng();
                if (markerLatLng.lat == lat && markerLatLng.lng == lon) {
                    layer.openPopup();
                }
            });
        });
        // ------------------------------------

        listContainer.appendChild(item);
        addMarkerToMap(quake, false);
    });
}
    
    function addMarkerToMap(quake, isLatest) {
        const [lat, lon] = quake.Coordinates.split(',');
        const magStyle = getMagnitudeStyle(quake.Magnitude);
        const markerOptions = {
            radius: isLatest ? magStyle.size * 1.5 : magStyle.size,
            fillColor: magStyle.color,
            color: '#fff',
            weight: 1.5,
            opacity: 1,
            fillOpacity: 0.8
        };
        const circle = L.circleMarker([lat, lon], markerOptions);
        const popupContent = `<b>${quake.Wilayah}</b><br>Magnitudo: ${quake.Magnitude} | Kedalaman: ${quake.Kedalaman}`;
        circle.bindPopup(popupContent);
        // Tooltip on hover
        circle.on('mouseover', function (e) { this.openPopup(); });
        circle.on('mouseout', function (e) { this.closePopup(); });
        quakeMarkers.addLayer(circle);
    }

    function generateSummary(quakes) {
        const now = dayjs();
        const quakesInLast24Hours = quakes.filter(q => now.diff(dayjs(q.DateTime), 'hour') <= 24);
        if (quakesInLast24Hours.length === 0) {
            document.getElementById('summary-content').innerHTML = `<p>Tidak ada gempabumi signifikan (M 5.0+) dalam 24 jam terakhir.</p>`;
            return;
        }
        const highestMag = Math.max(...quakesInLast24Hours.map(q => parseFloat(q.Magnitude)));
        const highestMagQuake = quakesInLast24Hours.find(q => parseFloat(q.Magnitude) === highestMag);
        document.getElementById('summary-content').innerHTML = `
            <p>Dalam 24 jam terakhir, terjadi <b>${quakesInLast24Hours.length}</b> gempabumi signifikan (M 5.0+).</p>
            <p>Magnitudo tertinggi <b>${highestMag.toFixed(1)} M</b> di ${highestMagQuake.Wilayah}.</p>`;
    }

  // === FUNGSI UTAMA PENGAMBIL DATA (DENGAN PERBAIKAN) ===
    async function fetchAllData() {
        try {
            quakeMarkers.clearLayers();
            document.querySelector('#latest-quake h2').innerHTML = '<i class="ph-fill ph-pulse"></i> Gempabumi Terbaru';

            const responses = await Promise.all([
                fetch(`https://api.allorigins.win/raw?url=${encodeURIComponent(LATEST_QUAKE_URL)}`),
                fetch(`https://api.allorigins.win/raw?url=${encodeURIComponent(RECENT_QUAKES_URL)}`),
                fetch(`https://api.allorigins.win/raw?url=${encodeURIComponent(FELT_QUAKES_URL)}`)
            ]);
            const [latestData, recentData, feltData] = await Promise.all(responses.map(res => res.json()));

            // --- PERBAIKAN UTAMA ADA DI SINI ---
            const latestQuake = latestData && latestData.Infogempa ? latestData.Infogempa.gempa : null;
            const recentQuakes = recentData && recentData.Infogempa ? recentData.Infogempa.gempa : [];
            const feltQuakes = feltData && feltData.Infogempa ? feltData.Infogempa.gempa : [];
            // ------------------------------------

            if (latestQuake) {
                displayLatestQuake(latestQuake);
                addMarkerToMap(latestQuake, true);
            }
            
            displayQuakeList(recentQuakes, 'terkini-list');
            displayQuakeList(feltQuakes, 'dirasakan-list');
            
            generateSummary(recentQuakes);

            document.getElementById('update-time').textContent = dayjs().format('HH:mm:ss');
        } catch (error) {
            console.error("Gagal memuat semua data gempa:", error);
            document.getElementById('summary-content').innerHTML = `<p>Gagal memuat data dari server BMKG. Coba muat ulang halaman.</p>`;
        }
    }

    // === LOGIKA TAB & AUTO-REFRESH ===
    const tabs = document.querySelectorAll('.tab-btn');
    tabs.forEach(tab => {
        tab.addEventListener('click', () => {
            document.querySelector('.tab-btn.active').classList.remove('active');
            document.querySelector('.quake-list.active').classList.remove('active');
            tab.classList.add('active');
            document.getElementById(tab.dataset.target).classList.add('active');
        });
    });

    // Jalankan pertama kali, lalu set interval untuk auto-refresh
    fetchAllData();
    setInterval(fetchAllData, REFRESH_INTERVAL);
});