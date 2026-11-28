import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { toast } from 'sonner';
import { LogIn, UserPlus, Mail, Lock, User as UserIcon, Loader2, Shield, Eye, EyeOff } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { motion, AnimatePresence } from 'framer-motion';
import { QRCodeSVG } from 'qrcode.react';
import { useAppConfig } from '@/hooks/useAppConfig';

export default function AuthPage() {
  const [isLogin, setIsLogin] = useState(true);
  const [loading, setLoading] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  
  // MFA States
  const [mfaStep, setMfaStep] = useState<'none' | 'enroll' | 'verify'>('none');
  const [factorId, setFactorId] = useState('');
  const [qrCodeData, setQrCodeData] = useState('');
  const [mfaCode, setMfaCode] = useState('');
  
  const navigate = useNavigate();
  const { localSignIn } = useAuth();
  const { isGlobal2FAEnabled } = useAppConfig();

  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.defaultMuted = true;
      videoRef.current.muted = true;
      videoRef.current.play().catch(err => {
        console.warn("Video autoplay prevented:", err);
      });
    }
  }, []);

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    try {
      if (isLogin) {
        const localResult = await localSignIn(email, password);
        if (localResult.success) {
          
          if (localResult.method === 'supabase') {
            if (!isGlobal2FAEnabled) {
              toast.success('Welcome! Login successful.');
              navigate('/dashboard');
              setLoading(false);
              return;
            }

            // Check MFA Status
            const { data: mfaData, error: mfaError } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
            
            if (mfaError) {
              toast.error('Failed to check security level.');
              setLoading(false);
              return;
            }

            if (mfaData.nextLevel === 'aal2') {
               if (mfaData.currentLevel === 'aal1') {
                  const { data: factors } = await supabase.auth.mfa.listFactors();
                  
                  const totpFactors = factors?.all?.filter(f => f.factor_type === 'totp') || [];
                  if (totpFactors.length > 0) {
                     setFactorId(totpFactors[0].id);
                     
                     if (totpFactors[0].status === 'unverified') {
                        setMfaStep('enroll');
                     } else {
                        setMfaStep('verify');
                     }
                  } else {
                     toast.error('No MFA factors found. Please contact support to reset your account.');
                     setLoading(false);
                     return;
                  }
                  
                  setMfaStep('verify');
                  setLoading(false);
                  return;
               } else {
                  toast.success('Welcome! Login successful.');
                  navigate('/dashboard');
               }
            } else {
                 const { data: existingFactors } = await supabase.auth.mfa.listFactors();
                 const unverifiedFactors = existingFactors?.all?.filter(f => f.status === 'unverified') || [];
                 if (unverifiedFactors.length > 0) {
                    await supabase.auth.mfa.unenroll({ factorId: unverifiedFactors[0].id });
                 }

                 setMfaStep('enroll');
                 const { data, error } = await supabase.auth.mfa.enroll({ factorType: 'totp' });
                 if (error) {
                    console.error("MFA Enroll Error:", error);
                    toast.error(error.message || 'Failed to start 2FA enrollment');
                    setMfaStep('none');
                    setLoading(false);
                    return;
                 }
                 setFactorId(data.id);
                 setQrCodeData(data.totp.uri);
                 setLoading(false);
                 return;
            }
          } else {
            toast.success('Welcome! Login successful.');
            navigate('/dashboard');
          }

        } else {
          toast.error(localResult.error || 'Invalid login credentials.');
        }
      } else {
        const { data, error } = await supabase.auth.signUp({ 
          email, 
          password,
          options: { data: { full_name: fullName } }
        });
        
        if (error) throw error;

        if (data.user) {
          const { error: dbError } = await supabase.from('users').insert({
            id: data.user.id,
            name: fullName,
            email: email,
            role: 'admin'
          });
          
          if (dbError) console.error('Error creating user profile:', dbError);
        }

        toast.success('Registration successful! Please check your email for verification.');
        setIsLogin(true);
      }
    } catch (error: any) {
      toast.error(error.message || 'Something went wrong. Please try again.');
    } finally {
      if (mfaStep === 'none') {
        setLoading(false);
      }
    }
  };

  const handleMfaVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const challenge = await supabase.auth.mfa.challenge({ factorId });
      if (challenge.error) throw challenge.error;
      
      const verify = await supabase.auth.mfa.verify({
        factorId,
        challengeId: challenge.data.id,
        code: mfaCode
      });
      if (verify.error) throw verify.error;

      toast.success('Authentication successful!');
      navigate('/dashboard');
    } catch (error: any) {
      toast.error(error.message || 'Invalid 2FA code.');
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = async () => {
    if (!email) {
      toast.error('Please enter your email address first to reset your password.');
      return;
    }
    
    setLoading(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email);
      
      if (error) throw error;
      
      toast.success('Password reset email sent! Please check your inbox.');
    } catch (error: any) {
      toast.error(error.message || 'Failed to send reset email.');
    } finally {
      setLoading(false);
    }
  };

  const containerVariants = {
    hidden: { opacity: 0 },
    visible: { 
      opacity: 1,
      transition: { staggerChildren: 0.1, delayChildren: 0.2 }
    }
  };

  const itemVariants = {
    hidden: { opacity: 0, y: 20 },
    visible: { opacity: 1, y: 0, transition: { type: "spring", stiffness: 300, damping: 24 } }
  };

  return (
    <div className="min-h-screen w-full flex flex-col justify-between overflow-x-hidden relative bg-slate-950 font-sans">
      {/* Background Video */}
      <video
        ref={videoRef}
        autoPlay
        loop
        muted
        playsInline
        preload="auto"
        className="absolute inset-0 w-full h-full object-cover z-0 pointer-events-none"
      >
        <source src="/home.mp4" type="video/mp4" />
      </video>

      {/* Modern Cinematic Overlay */}
      <div className="absolute inset-0 bg-slate-900/30 backdrop-blur-[1px] pointer-events-none z-0" />
      <div className="absolute inset-0 bg-gradient-to-t from-slate-950/30 via-transparent to-slate-950/20 pointer-events-none z-0" />

      {/* Top Bar Navigation */}
      <header className="relative z-10 w-full flex items-center justify-end px-6 sm:px-10 pt-6 sm:pt-8 max-w-7xl mx-auto">
        <div className="hidden sm:flex items-center gap-2.5 text-xs font-semibold text-white/80 bg-white/10 backdrop-blur-md px-4 py-2 rounded-full border border-white/15 shadow-lg">
          <Shield className="w-3.5 h-3.5 text-blue-400" />
          <span>KW&SC Official Portal • Government of Sindh</span>
        </div>
      </header>

      {/* Center: Frosted Glass Login Card */}
      <main className="relative z-10 flex-1 flex items-center justify-center px-4 py-8">
        <motion.div
          initial="hidden"
          animate="visible"
          variants={containerVariants}
          className="w-full max-w-[460px] bg-slate-900/30 backdrop-blur-[2px] border border-white/10 shadow-[0_20px_60px_rgba(0,0,0,0.6)] rounded-3xl p-7 sm:p-10 relative overflow-hidden"
        >
          {/* Top Decorative Ambient Glow Line */}
          <div className="absolute top-0 left-1/2 -translate-x-1/2 w-48 h-1 bg-gradient-to-r from-transparent via-blue-500 to-transparent rounded-full opacity-80" />

          {/* Header */}
          <motion.div variants={itemVariants} className="text-center mb-7">
            <div className="w-16 h-16 rounded-2xl bg-white/10 backdrop-blur-md border border-white/20 flex items-center justify-center mx-auto mb-4 shadow-inner shadow-white/10">
              <img src="/kwsc-logo.png" alt="KWSC" className="w-11 h-11 object-contain drop-shadow" />
            </div>
            <span className="text-xs font-bold auth-text-white uppercase tracking-widest block mb-1">
              One Window Facility
            </span>
            <h1 className="text-3xl font-extrabold auth-text-white tracking-tight mb-2">
              {mfaStep !== 'none' ? 'Two-Factor Auth' : isLogin ? 'Welcome Back' : 'Create Account'}
            </h1>
            <p className="text-sm auth-text-white font-normal leading-relaxed">
              {mfaStep === 'enroll' 
                ? 'Scan the QR code with your Authenticator app' 
                : mfaStep === 'verify'
                ? 'Enter the 6-digit code from your Authenticator app'
                : isLogin 
                ? 'Sign in to access your enterprise dashboard' 
                : 'Join the enterprise management system'}
            </p>
          </motion.div>

          {/* Form */}
          {mfaStep !== 'none' ? (
            <form onSubmit={handleMfaVerify} className="space-y-4">
              {mfaStep === 'enroll' && qrCodeData && (
                <motion.div variants={itemVariants} className="flex flex-col items-center justify-center p-5 bg-white/95 rounded-2xl mb-4 w-fit mx-auto shadow-md">
                  <QRCodeSVG value={qrCodeData} size={180} />
                </motion.div>
              )}
              
              <motion.div variants={itemVariants} className="space-y-1.5">
                <div className="relative group">
                  <Lock className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400 group-focus-within:text-blue-400 transition-colors" />
                  <Input 
                    id="mfaCode" 
                    type="text" 
                    placeholder="6-digit Code"
                    className="pl-12 h-13 bg-white/10 border-white/15 text-white placeholder:text-slate-400 focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:border-blue-500/50 rounded-xl transition-all text-center tracking-widest text-2xl font-mono shadow-inner" 
                    required 
                    value={mfaCode}
                    onChange={(e) => setMfaCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  />
                </div>
              </motion.div>

              <motion.div variants={itemVariants} className="pt-2">
                <Button 
                  className="w-full h-13 bg-gradient-to-r from-blue-600 via-blue-500 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white font-bold text-base rounded-xl shadow-lg shadow-blue-600/30 hover:shadow-blue-600/50 hover:scale-[1.01] active:scale-[0.99] transition-all" 
                  disabled={loading || mfaCode.length < 6}
                >
                  {loading ? (
                    <Loader2 className="w-5 h-5 animate-spin mr-2" />
                  ) : (
                    <Lock className="w-5 h-5 mr-2" />
                  )}
                  Verify & Access
                </Button>
              </motion.div>
              
              <div className="text-center mt-3">
                 <button 
                   type="button"
                   onClick={() => setMfaStep('none')}
                   className="text-xs font-semibold auth-text-white transition-colors"
                 >
                   Cancel & Return to Login
                 </button>
              </div>
            </form>
          ) : (
            <form onSubmit={handleAuth} className="space-y-4">
              <AnimatePresence mode="wait">
                {!isLogin && (
                  <motion.div 
                    key="name"
                    initial={{ opacity: 0, height: 0, overflow: 'hidden' }}
                    animate={{ opacity: 1, height: 'auto', overflow: 'visible' }}
                    exit={{ opacity: 0, height: 0, overflow: 'hidden' }}
                    transition={{ duration: 0.3 }}
                    className="space-y-1.5"
                  >
                    <div className="relative group">
                      <UserIcon className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400 group-focus-within:text-blue-400 transition-colors" />
                      <Input 
                        id="name" 
                        placeholder="Full Name" 
                        className="pl-12 h-13 bg-white/10 border-white/15 text-slate-900 placeholder:text-slate-600 focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:border-blue-500/50 rounded-xl transition-all text-sm shadow-inner" 
                        required={!isLogin}
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                      />
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              <motion.div variants={itemVariants} className="space-y-1.5">
                <div className="relative group">
                  <Mail className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400 group-focus-within:text-blue-400 transition-colors" />
                  <Input 
                    id="email" 
                    type="email" 
                    placeholder="Email Address" 
                    className="pl-12 h-13 bg-white/10 border-white/15 text-slate-900 placeholder:text-slate-600 focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:border-blue-500/50 rounded-xl transition-all text-sm shadow-inner" 
                    required 
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>
              </motion.div>

              <motion.div variants={itemVariants} className="space-y-1.5">
                <div className="relative group">
                  <Lock className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400 group-focus-within:text-blue-400 transition-colors" />
                  <Input 
                    id="password" 
                    type={showPassword ? "text" : "password"}
                    placeholder="Password"
                    className="pl-12 pr-12 h-13 bg-white/10 border-white/15 text-white placeholder:text-slate-400 focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:border-blue-500/50 rounded-xl transition-all text-sm shadow-inner" 
                    required 
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white transition-colors"
                  >
                    {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                  </button>
                </div>
                {isLogin && (
                  <div className="flex justify-end pt-1">
                    <button type="button" onClick={handleForgotPassword} className="text-xs font-medium auth-text-white transition-colors">
                      Forgot Password?
                    </button>
                  </div>
                )}
              </motion.div>

              <motion.div variants={itemVariants} className="pt-2">
                <Button 
                  className="w-full h-13 bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-xl shadow-md transition-colors flex items-center justify-center gap-2" 
                  disabled={loading}
                >
                  {loading ? (
                    <Loader2 className="w-5 h-5 animate-spin" />
                  ) : isLogin ? (
                    <LogIn className="w-5 h-5" />
                  ) : (
                    <UserPlus className="w-5 h-5" />
                  )}
                  <span>{isLogin ? 'Access Portal' : 'Register Account'}</span>
                </Button>
              </motion.div>
            </form>
          )}

          {mfaStep === 'none' && (
            <motion.div variants={itemVariants} className="mt-6 text-center">
              <p className="text-sm auth-text-white font-normal">
                {isLogin ? "Don't have an account?" : "Already have an account?"}{' '}
                <button 
                  type="button" 
                  onClick={() => {
                    setIsLogin(!isLogin);
                    setFullName('');
                    setPassword('');
                  }}
                  className="font-bold auth-text-white hover:underline transition-colors"
                >
                  {isLogin ? 'Register' : 'Sign In'}
                </button>
              </p>
            </motion.div>
          )}

          {/* Card Footer Text */}
          <div className="mt-6 pt-4 text-center text-xs auth-text-white font-medium border-t border-white/10">
            &copy; {new Date().getFullYear()} Karachi Water & Sewerage Corporation
          </div>
        </motion.div>
      </main>

      {/* Footer Bottom Bar */}
      <footer className="relative z-10 w-full text-center pb-4 text-xs auth-text-white">
        Enterprise Resource & Tracking System • All Rights Reserved
      </footer>
    </div>
  );
}
