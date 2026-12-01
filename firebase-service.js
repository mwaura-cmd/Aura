/**
 * Aura Nails Hub - Firebase Service Module
 * Uses Firestore for shared media and reads older browser-local sets.
 */

const STUDIO_ADMIN_EMAIL = 'auranailshubembu@gmail.com';
const PORTFOLIO_PHOTO_LIMIT = 900000;

function portfolioMediaItems(set) {
    if (Array.isArray(set.media) && set.media.length) return set.media;
    return [set.videoUrl ? { type: 'video', url: set.videoUrl } : { type: 'photo', url: set.imageUrl }];
}

function portfolioMediaKey(item) {
    return item.id || `${item.type}:${item.url}`;
}

function portfolioClipUrl(value) {
    const input = value.trim();
    if (/^media\/[a-z0-9_-]+\.(?:mp4|webm)$/i.test(input)) return input;
    let url;
    try {
        url = new URL(input);
    } catch {
        throw new Error('Enter a direct MP4 or WebM video link.');
    }
    if (url.protocol !== 'https:' || url.username || url.password || !/\.(?:mp4|webm)$/i.test(url.pathname)) {
        throw new Error('Enter a direct HTTPS link to an MP4 or WebM video.');
    }
    return url.href;
}

function parsePortfolioPrice(value) {
    if (value == null || String(value).trim() === '') return null;
    const price = Number(value);
    if (!Number.isInteger(price) || price < 1 || price > 100000) {
        throw new Error('Enter a whole price from Ksh 1 to 100,000, or leave it blank.');
    }
    return price;
}

async function preparePortfolioPhoto(file) {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file?.type) || !file.size) {
        throw new Error('Choose a JPG, PNG or WebP photo.');
    }
    if (file.size > 20 * 1024 * 1024) {
        throw new Error('Choose a photo under 20 MB.');
    }

    const image = await createImageBitmap(file).catch(() => {
        throw new Error('This photo could not be opened. Try a different file.');
    });
    const canvas = document.createElement('canvas');
    try {
        const scale = Math.min(1, 1280 / Math.max(image.width, image.height));
        canvas.width = Math.max(1, Math.round(image.width * scale));
        canvas.height = Math.max(1, Math.round(image.height * scale));
        const context = canvas.getContext('2d');
        context.fillStyle = '#fff';
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        for (const quality of [0.85, 0.7, 0.55, 0.4]) {
            const photo = canvas.toDataURL('image/jpeg', quality);
            if (photo.startsWith('data:image/jpeg;base64,') && photo.length <= PORTFOLIO_PHOTO_LIMIT) return photo;
        }
        throw new Error('This photo is too large to publish. Choose a smaller photo.');
    } finally {
        image.close();
    }
}

class FirebaseManager {
    constructor() {
        this.app = null;
        this.db = null;
        this.auth = null;
        this.isInitialized = false;
        this.isOnline = navigator.onLine;
        this.listeners = [];
        this.storageKey = 'auranailshub_custom_sets';
        this.configKey = 'auranailshub_firebase_config';
        
        window.addEventListener('online', () => { this.isOnline = true; });
        window.addEventListener('offline', () => { this.isOnline = false; });
    }

    getConfig() {
        try {
            const saved = JSON.parse(localStorage.getItem(this.configKey));
            if (saved?.apiKey && saved?.projectId) {
                return { ...saved, authDomain: saved.authDomain || `${saved.projectId}.firebaseapp.com` };
            }
        } catch (e) {
            console.warn("Could not load Firebase config from LocalStorage", e);
        }
        const env = window.AURA_ENV || {};
        return {
            apiKey: env.FIREBASE_API_KEY,
            authDomain: env.FIREBASE_AUTH_DOMAIN || (env.FIREBASE_PROJECT_ID && `${env.FIREBASE_PROJECT_ID}.firebaseapp.com`),
            projectId: env.FIREBASE_PROJECT_ID,
            storageBucket: env.FIREBASE_STORAGE_BUCKET,
            messagingSenderId: env.FIREBASE_MESSAGING_SENDER_ID,
            appId: env.FIREBASE_APP_ID
        };
    }

    saveConfig(config) {
        try {
            localStorage.setItem(this.configKey, JSON.stringify(config));
            return true;
        } catch (e) {
            console.error("Failed to save Firebase config", e);
            return false;
        }
    }

    initialize() {
        return this.initialization ??= this.connect();
    }

    async connect() {
        if (!window.firebaseApp) return { success: true, mode: 'local' };
        await window.envLoader?.ready;
        const config = this.getConfig();
        
        // If config has valid projectId and apiKey, attempt to initialize Firebase
        if (config.apiKey && config.projectId && window.firebaseApp) {
            try {
                const { initializeApp } = window.firebaseApp;
                const { getFirestore } = window.firebaseFirestore;
                this.app = initializeApp(config, 'auranailshub-app');
                this.db = getFirestore(this.app);
                this.isInitialized = true;
                console.log("⚡ Firebase connected successfully to project:", config.projectId);
                return { success: true, mode: 'firebase' };
            } catch (err) {
                console.warn("Firebase init failed, switching to local mode:", err.message);
                this.isInitialized = false;
                return { success: false, mode: 'local', error: err.message };
            }
        } else {
            console.log("💾 Running in Local Persistence Mode (Firebase ready on config).");
            this.isInitialized = false;
            return { success: true, mode: 'local' };
        }
    }

    getAdminAuth() {
        if (!this.app || !window.firebaseAuth) {
            throw new Error('Studio sign-in is unavailable. Try reloading the page.');
        }
        return this.auth ??= window.firebaseAuth.getAuth(this.app);
    }

    async isStudioAdmin(user = this.auth?.currentUser) {
        if (!user) return false;
        const { claims, signInProvider } = await user.getIdTokenResult();
        return signInProvider === 'google.com'
            && claims.email === STUDIO_ADMIN_EMAIL
            && claims.email_verified === true;
    }

    async signInAsStudioAdmin() {
        const auth = this.getAdminAuth();
        const { GoogleAuthProvider, signInWithPopup, signOut } = window.firebaseAuth;
        const provider = new GoogleAuthProvider();
        provider.setCustomParameters({ prompt: 'select_account', login_hint: STUDIO_ADMIN_EMAIL });
        const { user } = await signInWithPopup(auth, provider);
        if (!(await this.isStudioAdmin(user))) {
            await signOut(auth);
            throw new Error('Use the studio Google account to publish media.');
        }
    }

    // Get all nail sets (combines local sets or Firestore)
    async getSets() {
        if (this.isInitialized && this.db && window.firebaseFirestore) {
            try {
                const { collection, getDocs, query, orderBy } = window.firebaseFirestore;
                const setsCol = collection(this.db, 'nail_sets');
                const q = query(setsCol, orderBy('createdAt', 'desc'));
                const snapshot = await getDocs(q);
                
                const firebaseSets = [];
                snapshot.forEach(doc => {
                    firebaseSets.push({ ...doc.data(), id: doc.id });
                });
                
                if (firebaseSets.length > 0) {
                    return firebaseSets;
                }
            } catch (err) {
                console.warn("Error fetching from Firestore, falling back to local:", err);
            }
        }
        
        // Local fallback
        return this.getLocalSets();
    }

    // Subscribe to real-time updates
    subscribeToSets(onUpdateCallback) {
        if (this.isInitialized && this.db && window.firebaseFirestore) {
            try {
                const { collection, onSnapshot, query, orderBy } = window.firebaseFirestore;
                const setsCol = collection(this.db, 'nail_sets');
                const q = query(setsCol, orderBy('createdAt', 'desc'));
                
                const unsubscribe = onSnapshot(q, (snapshot) => {
                    const sets = [];
                    snapshot.forEach(doc => sets.push({ ...doc.data(), id: doc.id }));
                    onUpdateCallback(sets);
                }, (error) => {
                    console.warn("Firestore snapshot listener error:", error);
                    onUpdateCallback(this.getLocalSets());
                });

                this.listeners.push(unsubscribe);
                return unsubscribe;
            } catch (err) {
                console.warn("Failed to attach snapshot listener", err);
            }
        }
        
        // Local mode immediate return
        onUpdateCallback(this.getLocalSets());
        return () => {};
    }

    async requireStudioWriteAccess() {
        if (!this.isInitialized || !this.isOnline) {
            throw new Error('Connect to Firebase before saving changes.');
        }
        const auth = this.getAdminAuth();
        if (!(await this.isStudioAdmin(auth.currentUser))) {
            throw new Error('Sign in with the studio Google account to save changes.');
        }
    }

    async uploadSet(setData) {
        await this.requireStudioWriteAccess();
        if (!['work', 'inspo'].includes(setData.destination)) {
            throw new Error('Choose Work or Inspo.');
        }
        if (!setData.imageUrl?.startsWith('data:image/jpeg;base64,') || setData.imageUrl.length > PORTFOLIO_PHOTO_LIMIT) {
            throw new Error('Choose a photo to publish.');
        }
        const { collection, doc, setDoc } = window.firebaseFirestore;
        const ref = doc(collection(this.db, 'nail_sets'));
        const item = {
            id: ref.id,
            destination: setData.destination,
            title: setData.title || 'Custom Luxury Look',
            category: setData.category || 'Gel Polish',
            style: setData.style || 'Custom Artistry',
            description: setData.description || '',
            price: setData.destination === 'work' ? parsePortfolioPrice(setData.price) : 0,
            imageUrl: setData.imageUrl,
            tags: (setData.tags || '').split(',').map(tag => tag.trim()).filter(Boolean),
            isCustomUpload: true,
            createdAt: new Date().toISOString(),
            likes: 0
        };

        await setDoc(ref, item);
        return item;
    }

    async updateSetPrice(id, value) {
        await this.requireStudioWriteAccess();
        const { doc, updateDoc } = window.firebaseFirestore;
        await updateDoc(doc(this.db, 'nail_sets', id), { price: parsePortfolioPrice(value) });
    }

    async updateSetDetails(id, details) {
        await this.requireStudioWriteAccess();
        const title = details.title.trim();
        const category = details.category.trim();
        const style = details.style.trim();
        const description = details.description.trim();
        const tags = details.tags.split(',').map(tag => tag.trim()).filter(Boolean);
        if (!title || !category) throw new Error('Enter a name and category.');
        if (title.length > 100 || category.length > 80 || style.length > 180
            || description.length > 500 || details.tags.length > 180) {
            throw new Error('Shorten the set details to fit the field limits.');
        }
        const { doc, updateDoc } = window.firebaseFirestore;
        await updateDoc(doc(this.db, 'nail_sets', id), { title, category, style, description, tags });
    }

    async getSetPhoto(setId, photoId) {
        const { doc, getDoc } = window.firebaseFirestore;
        const snapshot = await getDoc(doc(this.db, 'nail_sets', setId, 'photos', photoId));
        const imageUrl = snapshot.data()?.imageUrl;
        if (typeof imageUrl !== 'string' || !imageUrl.startsWith('data:image/jpeg;base64,')) {
            throw new Error('This photo is unavailable.');
        }
        return imageUrl;
    }

    async insertSetMedia(setId, anchor, position, media) {
        await this.requireStudioWriteAccess();
        if (!['before', 'after'].includes(position) || !['photo', 'video'].includes(media.type)) {
            throw new Error('Choose where to add the media.');
        }
        const label = media.label.trim();
        if (label.length > 100) throw new Error('Use a shorter media label.');
        const { collection, doc, runTransaction } = window.firebaseFirestore;
        const setRef = doc(this.db, 'nail_sets', setId);
        const photoRef = doc(collection(setRef, 'photos'));
        const item = { id: photoRef.id, type: media.type, label };
        if (media.type === 'photo') {
            if (typeof media.imageUrl !== 'string' || !media.imageUrl.startsWith('data:image/jpeg;base64,')
                || media.imageUrl.length > PORTFOLIO_PHOTO_LIMIT) {
                throw new Error('Choose a photo to add.');
            }
            item.photoId = photoRef.id;
        } else {
            item.url = portfolioClipUrl(media.url);
        }
        return runTransaction(this.db, async transaction => {
            const set = (await transaction.get(setRef)).data();
            if (!set || set.destination === 'inspo') throw new Error('This Work set is unavailable.');
            const items = [...portfolioMediaItems(set)];
            const index = items.findIndex(entry => portfolioMediaKey(entry) === anchor);
            if (index === -1) throw new Error('The gallery changed. Reopen the set and try again.');
            items.splice(index + Number(position === 'after'), 0, item);
            if (item.photoId) transaction.set(photoRef, { imageUrl: media.imageUrl });
            transaction.update(setRef, { media: items });
            return { items, item };
        });
    }

    // Delete a set
    async deleteSet(id) {
        if (this.isInitialized && this.db && window.firebaseFirestore) {
            try {
                const { doc, deleteDoc } = window.firebaseFirestore;
                await deleteDoc(doc(this.db, 'nail_sets', id));
            } catch (err) {
                console.warn("Firestore delete failed:", err);
            }
        }
        this.deleteLocalSet(id);
    }

    // Local Storage Helpers
    getLocalSets() {
        try {
            const raw = localStorage.getItem(this.storageKey);
            return raw ? JSON.parse(raw) : [];
        } catch (e) {
            console.error("Failed to read local sets:", e);
            return [];
        }
    }

    deleteLocalSet(id) {
        const current = this.getLocalSets();
        const updated = current.filter(s => s.id !== id);
        localStorage.setItem(this.storageKey, JSON.stringify(updated));
    }
}

// Global instance
window.firebaseManager = new FirebaseManager();
