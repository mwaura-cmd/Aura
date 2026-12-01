const fs = require('fs');

const envKeys = [
    'VITE_BRAND_NAME',
    'VITE_ARTIST_NAME',
    'VITE_PHONE_NUMBER',
    'VITE_LOCATION',
    'VITE_DEPOSIT_PERCENTAGE',
    'VITE_PAYSTACK_PUBLIC_KEY',
    'VITE_PAYSTACK_BANK_NAME',
    'VITE_PAYSTACK_ACC_NAME',
    'VITE_PAYSTACK_ACC_NUMBER',
    'VITE_CONTACT_EMAIL',
    'VITE_FIREBASE_API_KEY',
    'VITE_FIREBASE_AUTH_DOMAIN',
    'VITE_FIREBASE_PROJECT_ID',
    'VITE_FIREBASE_STORAGE_BUCKET',
    'VITE_FIREBASE_MESSAGING_SENDER_ID',
    'VITE_FIREBASE_APP_ID'
];

const envJson = {};

envKeys.forEach(key => {
    // Check for the variable with VITE_ prefix, or without it
    const cleanKey = key.replace(/^VITE_/, '');
    const val = (process.env[key] || process.env[cleanKey])?.trim();

    if (cleanKey === 'PAYSTACK_PUBLIC_KEY' && val && !/^pk_(?:live|test)_[a-z0-9]+$/i.test(val)) {
        console.warn('Ignoring invalid Paystack public key configuration.');
        return;
    }
    
    if (val) {
        if (cleanKey === 'DEPOSIT_PERCENTAGE') {
            envJson[cleanKey] = Number(val);
        } else {
            envJson[cleanKey] = val;
        }
    }
});

fs.writeFileSync('env-vars.json', JSON.stringify(envJson, null, 2));
console.log('Generated env-vars.json for the static site.');
