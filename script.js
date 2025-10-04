 import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-app.js';
        import { getDatabase, ref, set } from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-database.js';
        import { getAuth, signInWithEmailAndPassword, onAuthStateChanged, signOut } from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js';

        // Firebase configuration
        const firebaseConfig = {
            apiKey: "AIzaSyA2_R8fnWilxYeak1rIXpd2OH-44NZ7P7o",
            authDomain: "bus-driver-duet.firebaseapp.com",
            databaseURL: "https://bus-driver-duet-default-rtdb.asia-southeast1.firebasedatabase.app",
            projectId: "bus-driver-duet",
            storageBucket: "bus-driver-duet.firebasestorage.app",
            messagingSenderId: "412883985841",
            appId: "1:412883985841:web:99cf2eafe70b4dab864990"
        };

        // Initialize Firebase
        const app = initializeApp(firebaseConfig);
        const database = getDatabase(app);
        const auth = getAuth(app);

        // Global variables
        let map;
        let driverMarker;
        let watchId = null;
        let isTracking = false;
        let updateCount = 0;
        let lastPosition = null;
        let lastTimestamp = null;
        let currentUser = null;

        // Check authentication state
        onAuthStateChanged(auth, (user) => {
            if (user) {
                currentUser = user;
                showDriverScreen();
            } else {
                currentUser = null;
                document.getElementById('loginScreen').style.display = 'flex';
                document.getElementById('driverScreen').style.display = 'none';
            }
        });

        // Handle login
        window.handleLogin = async function(event) {
            event.preventDefault();
            
            const email = document.getElementById('email').value;
            const password = document.getElementById('password').value;
            const errorMessage = document.getElementById('errorMessage');
            const loadingMessage = document.getElementById('loadingMessage');
            const loginBtn = document.getElementById('loginBtn');

            // Show loading state
            errorMessage.style.display = 'none';
            loadingMessage.style.display = 'block';
            loginBtn.disabled = true;

            try {
                await signInWithEmailAndPassword(auth, email, password);
                // User will be automatically redirected by onAuthStateChanged
            } catch (error) {
                console.error('Login error:', error);
                loadingMessage.style.display = 'none';
                loginBtn.disabled = false;
                
                let errorMsg = 'Invalid email or password';
                if (error.code === 'auth/invalid-email') {
                    errorMsg = 'Invalid email format';
                } else if (error.code === 'auth/user-disabled') {
                    errorMsg = 'This account has been disabled';
                } else if (error.code === 'auth/user-not-found' || error.code === 'auth/wrong-password') {
                    errorMsg = 'Invalid email or password';
                } else if (error.code === 'auth/too-many-requests') {
                    errorMsg = 'Too many failed attempts. Please try again later';
                }
                
                errorMessage.textContent = errorMsg;
                errorMessage.style.display = 'block';
                
                setTimeout(() => {
                    errorMessage.style.display = 'none';
                }, 5000);
            }
        };

        // Show driver screen after login
        function showDriverScreen() {
            document.getElementById('loginScreen').style.display = 'none';
            document.getElementById('driverScreen').style.display = 'block';
            document.getElementById('loadingMessage').style.display = 'none';
            document.getElementById('loginBtn').disabled = false;
            
            if (!map) {
                initMap();
            }
        }

        // Handle logout
        window.handleLogout = async function() {
            if (isTracking) {
                stopRoute();
            }
            
            try {
                await signOut(auth);
                // Reset form
                document.getElementById('email').value = '';
                document.getElementById('password').value = '';
            } catch (error) {
                console.error('Logout error:', error);
            }
        };

        // Initialize map
        function initMap() {
            // Default center (Karachi)
            map = L.map('map').setView([24.8607, 67.0011], 13);
            
            L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
                attribution: '© OpenStreetMap contributors'
            }).addTo(map);

            // Create driver marker
            const driverIcon = L.divIcon({
                className: 'driver-marker',
                html: `
                    <div style="
                        width: 50px;
                        height: 50px;
                        background: #FF5722;
                        border-radius: 50%;
                        display: flex;
                        align-items: center;
                        justify-content: center;
                        font-size: 24px;
                        box-shadow: 0 0 0 10px rgba(255, 87, 34, 0.3);
                        border: 4px solid white;
                    ">🚌</div>
                `,
                iconSize: [50, 50],
                iconAnchor: [25, 25]
            });

            driverMarker = L.marker([24.8607, 67.0011], { icon: driverIcon }).addTo(map);

            // Try to get current location immediately
            if (navigator.geolocation) {
                navigator.geolocation.getCurrentPosition(
                    (position) => {
                        const lat = position.coords.latitude;
                        const lng = position.coords.longitude;
                        driverMarker.setLatLng([lat, lng]);
                        map.setView([lat, lng], 15);
                        document.getElementById('locationStatus').innerHTML = `📍 Location: ${lat.toFixed(6)}, ${lng.toFixed(6)}`;
                    },
                    (error) => {
                        document.getElementById('locationStatus').textContent = '⚠️ Please allow location access';
                    }
                );
            }
        }

        // Calculate speed between two positions
        function calculateSpeed(lat1, lng1, lat2, lng2, timeDiff) {
            const R = 6371; // Earth's radius in km
            const dLat = (lat2 - lat1) * Math.PI / 180;
            const dLng = (lng2 - lng1) * Math.PI / 180;
            const a = Math.sin(dLat/2) * Math.sin(dLat/2) +
                     Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
                     Math.sin(dLng/2) * Math.sin(dLng/2);
            const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
            const distance = R * c; // km
            const hours = timeDiff / 3600000; // Convert ms to hours
            return hours > 0 ? Math.round(distance / hours) : 0;
        }

        // Start tracking
        window.startRoute = function() {
            if (!currentUser) {
                alert('You must be logged in to start tracking');
                return;
            }

            if (!navigator.geolocation) {
                alert('Geolocation is not supported by your browser');
                return;
            }

            isTracking = true;
            document.getElementById('startBtn').style.display = 'none';
            document.getElementById('stopBtn').style.display = 'block';
            document.getElementById('status').className = 'status active';
            document.getElementById('status').innerHTML = '<span class="pulse-dot"></span>Route Active - Tracking Location';

            // Watch position with high accuracy
            watchId = navigator.geolocation.watchPosition(
                (position) => {
                    const lat = position.coords.latitude;
                    const lng = position.coords.longitude;
                    const timestamp = Date.now();
                    
                    // Calculate speed
                    let speed = 0;
                    if (lastPosition && lastTimestamp) {
                        const timeDiff = timestamp - lastTimestamp;
                        speed = calculateSpeed(lastPosition.lat, lastPosition.lng, lat, lng, timeDiff);
                    }
                    
                    lastPosition = { lat, lng };
                    lastTimestamp = timestamp;

                    // Update map
                    driverMarker.setLatLng([lat, lng]);
                    map.setView([lat, lng], 16);

                    // Update UI
                    document.getElementById('speedValue').textContent = speed;
                    document.getElementById('locationStatus').innerHTML = `
                        <span class="pulse-dot"></span>
                        Location: ${lat.toFixed(6)}, ${lng.toFixed(6)}
                    `;

                    // Send to Firebase (only if authenticated)
                    if (currentUser) {
                        const locationData = {
                            latitude: lat,
                            longitude: lng,
                            speed: speed,
                            timestamp: timestamp,
                            isActive: true,
                            driverId: currentUser.uid
                        };

                        set(ref(database, 'busLocation'), locationData)
                            .then(() => {
                                updateCount++;
                                document.getElementById('updateCount').textContent = updateCount;
                            })
                            .catch((error) => {
                                console.error('Error sending data:', error);
                                if (error.code === 'PERMISSION_DENIED') {
                                    alert('Permission denied. Please login again.');
                                    handleLogout();
                                }
                            });
                    }
                },
                (error) => {
                    console.error('Geolocation error:', error);
                    document.getElementById('locationStatus').textContent = '❌ Error getting location: ' + error.message;
                },
                {
                    enableHighAccuracy: true,
                    maximumAge: 0,
                    timeout: 5000
                }
            );
        };

        // Stop tracking
        window.stopRoute = function() {
            if (watchId) {
                navigator.geolocation.clearWatch(watchId);
                watchId = null;
            }

            isTracking = false;
            document.getElementById('startBtn').style.display = 'block';
            document.getElementById('stopBtn').style.display = 'none';
            document.getElementById('status').className = 'status inactive';
            document.getElementById('status').textContent = '📍 Route Stopped';

            // Update Firebase
            if (currentUser) {
                set(ref(database, 'busLocation/isActive'), false)
                    .catch((error) => {
                        console.error('Error updating status:', error);
                    });
            }

            document.getElementById('locationStatus').textContent = 'Location tracking stopped';
        };