/**
 * Aura Nails Hub - Environment Configuration Loader
 * Loads public configuration from env-vars.json.
 * Exposes window.envLoader.ready (Promise) so other scripts can
 * await env load before reading keys — this fixes the Paystack race condition.
 */

const DEFAULT_ENV = {
    BRAND_NAME: "Aura Nails Hub Embu",
    ARTIST_NAME: "Denis Mwaura",
    PHONE_NUMBER: "254741959888",
    LOCATION: "University of Embu & Surrounding Area",
    CONTACT_EMAIL: "auranailshubembu@gmail.com",
    DEPOSIT_PERCENTAGE: 30,
    PAYSTACK_PUBLIC_KEY: "",
    PAYSTACK_BANK_NAME: "Equity Bank",
    PAYSTACK_ACC_NAME: "AURA NAILS HUB",
    PAYSTACK_ACC_NUMBER: "0890184548340",
    FIREBASE_API_KEY: "",
    FIREBASE_PROJECT_ID: "",
    FIREBASE_STORAGE_BUCKET: "",
    FIREBASE_APP_ID: ""
};

class EnvLoader {
    constructor() {
        this.env = { ...DEFAULT_ENV };
        // ready resolves after env fetch finishes — await this before reading keys
        this._readyResolve = null;
        this.ready = new Promise(resolve => { this._readyResolve = resolve; });
        this.loadEnv();
    }

    async loadEnv() {
        try {
            const jsonRes = await fetch('env-vars.json?t=' + Date.now());
            if (jsonRes.ok) {
                const data = await jsonRes.json();
                this.env = { ...this.env, ...data };
            }
        } catch (e) {
            console.log("ℹ️ Using default/stored environment configuration.");
        }

        this.published = Object.freeze({ ...this.env });

        // Apply any stored localStorage overrides
        try {
            const stored = localStorage.getItem('auranailshub_env_overrides');
            if (stored) {
                const parsed = JSON.parse(stored);
                this.env = { ...this.env, ...parsed };
            }
        } catch (e) {
            console.warn("Could not load stored env overrides", e);
        }

        // Expose globally and signal ready
        window.AURA_ENV = this.env;
        this._readyResolve();
    }

    getPublished(key, fallback = '') {
        return this.published?.[key] ?? DEFAULT_ENV[key] ?? fallback;
    }

    get(key, fallback = '') {
        return this.env[key] !== undefined ? this.env[key] : fallback;
    }
}

window.envLoader = new EnvLoader();
