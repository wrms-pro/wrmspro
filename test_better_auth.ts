import { betterAuth } from 'better-auth'; 
betterAuth({ 
  emailAndPassword: { 
    enabled: true, 
    requireEmailVerification: true
  } 
});
