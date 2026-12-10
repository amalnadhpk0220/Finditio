import { useEffect, useRef, type FormEvent } from 'react';
import { ArrowRight, CheckCircle2, Lock, Mail, Shield, User } from 'lucide-react';
import { cn } from '@/lib/utils';

const vertexSmokeySource = `
  attribute vec4 a_position;
  void main() {
    gl_Position = a_position;
  }
`;

const fragmentSmokeySource = `
precision mediump float;

uniform vec2 iResolution;
uniform float iTime;
uniform vec2 iMouse;
uniform vec3 u_color;

void mainImage(out vec4 fragColor, in vec2 fragCoord){
    vec2 centeredUV = (2.0 * fragCoord - iResolution.xy) / min(iResolution.x, iResolution.y);

    float time = iTime * 0.5;

    vec2 mouse = iMouse / iResolution;
    vec2 rippleCenter = 2.0 * mouse - 1.0;

    vec2 distortion = centeredUV;
    for (float i = 1.0; i < 8.0; i++) {
        distortion.x += 0.5 / i * cos(i * 2.0 * distortion.y + time + rippleCenter.x * 3.1415);
        distortion.y += 0.5 / i * cos(i * 2.0 * distortion.x + time + rippleCenter.y * 3.1415);
    }

    float wave = abs(sin(distortion.x + distortion.y + time));
    float glow = smoothstep(0.9, 0.2, wave);

    fragColor = vec4(u_color * glow, 1.0);
}

void main() {
    mainImage(gl_FragColor, gl_FragCoord.xy);
}
`;

type BlurSize = 'none' | 'sm' | 'md' | 'lg' | 'xl' | '2xl' | '3xl';

interface SmokeyBackgroundProps {
  backdropBlurAmount?: BlurSize;
  color?: string;
  className?: string;
}

const blurClassMap: Record<BlurSize, string> = {
  none: 'backdrop-blur-none',
  sm: 'backdrop-blur-sm',
  md: 'backdrop-blur-md',
  lg: 'backdrop-blur-lg',
  xl: 'backdrop-blur-xl',
  '2xl': 'backdrop-blur-2xl',
  '3xl': 'backdrop-blur-3xl',
};

export function SmokeyBackground({
  backdropBlurAmount = 'sm',
  color = '#0E7490',
  className = '',
}: SmokeyBackgroundProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const mousePosRef = useRef({ x: 0, y: 0 });
  const isHoveringRef = useRef(false);

  const hexToRgb = (hex: string): [number, number, number] => {
    const clean = hex.replace('#', '');
    const r = parseInt(clean.substring(0, 2), 16) / 255;
    const g = parseInt(clean.substring(2, 4), 16) / 255;
    const b = parseInt(clean.substring(4, 6), 16) / 255;
    return [Number.isFinite(r) ? r : 0.05, Number.isFinite(g) ? g : 0.45, Number.isFinite(b) ? b : 0.56];
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const gl = canvas.getContext('webgl');
    if (!gl) return;

    const compileShader = (type: number, source: string): WebGLShader | null => {
      const shader = gl.createShader(type);
      if (!shader) return null;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        gl.deleteShader(shader);
        return null;
      }
      return shader;
    };

    const vertexShader = compileShader(gl.VERTEX_SHADER, vertexSmokeySource);
    const fragmentShader = compileShader(gl.FRAGMENT_SHADER, fragmentSmokeySource);
    if (!vertexShader || !fragmentShader) return;

    const program = gl.createProgram();
    if (!program) return;
    gl.attachShader(program, vertexShader);
    gl.attachShader(program, fragmentShader);
    gl.linkProgram(program);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;

    gl.useProgram(program);

    const positionBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);

    const positionLocation = gl.getAttribLocation(program, 'a_position');
    gl.enableVertexAttribArray(positionLocation);
    gl.vertexAttribPointer(positionLocation, 2, gl.FLOAT, false, 0, 0);

    const iResolutionLocation = gl.getUniformLocation(program, 'iResolution');
    const iTimeLocation = gl.getUniformLocation(program, 'iTime');
    const iMouseLocation = gl.getUniformLocation(program, 'iMouse');
    const uColorLocation = gl.getUniformLocation(program, 'u_color');

    const startTime = Date.now();
    const [r, g, b] = hexToRgb(color);
    gl.uniform3f(uColorLocation, r, g, b);

    const prefersReducedMotion =
      typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    let rafId = 0;

    const render = () => {
      const width = canvas.clientWidth || 1;
      const height = canvas.clientHeight || 1;
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      gl.viewport(0, 0, width, height);

      const currentTime = prefersReducedMotion ? 0.5 : (Date.now() - startTime) / 1000;
      const { x, y } = mousePosRef.current;

      gl.uniform2f(iResolutionLocation, width, height);
      gl.uniform1f(iTimeLocation, currentTime);
      gl.uniform2f(
        iMouseLocation,
        isHoveringRef.current ? x : width / 2,
        isHoveringRef.current ? height - y : height / 2,
      );

      gl.drawArrays(gl.TRIANGLES, 0, 6);
      if (!prefersReducedMotion) {
        rafId = requestAnimationFrame(render);
      }
    };

    const handlePointerMove = (event: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      const inside =
        event.clientX >= rect.left &&
        event.clientX <= rect.right &&
        event.clientY >= rect.top &&
        event.clientY <= rect.bottom;
      isHoveringRef.current = inside;
      if (inside) {
        mousePosRef.current = { x: event.clientX - rect.left, y: event.clientY - rect.top };
      }
    };

    if (!prefersReducedMotion) {
      window.addEventListener('pointermove', handlePointerMove);
    }
    render();

    return () => {
      cancelAnimationFrame(rafId);
      if (!prefersReducedMotion) {
        window.removeEventListener('pointermove', handlePointerMove);
      }
    };
  }, [color]);

  const finalBlurClass = blurClassMap[backdropBlurAmount] || blurClassMap.sm;

  return (
    <div
      className={cn(
        'absolute inset-0 w-full h-full overflow-hidden bg-gradient-to-br from-[#060B16] via-[#0B1D36] to-[#060B16]',
        className,
      )}
    >
      <canvas
        ref={canvasRef}
        role="img"
        aria-label="Interactive animated wave backdrop"
        className="w-full h-full block"
      />
      <div className={`absolute inset-0 ${finalBlurClass} bg-[#060B16]/25`} />
    </div>
  );
}

export type AuthMode = 'login' | 'register' | 'admin';

export interface LoginFormProps {
  mode: AuthMode;
  onModeChange: (mode: AuthMode) => void;
  fullName: string;
  onFullNameChange: (val: string) => void;
  email: string;
  onEmailChange: (val: string) => void;
  password: string;
  onPasswordChange: (val: string) => void;
  loading: boolean;
  error: string | null;
  info: string | null;
  onSubmit: (e: FormEvent) => void;
}

export function LoginForm({
  mode,
  onModeChange,
  fullName,
  onFullNameChange,
  email,
  onEmailChange,
  password,
  onPasswordChange,
  loading,
  error,
  info,
  onSubmit,
}: LoginFormProps) {
  const isRegister = mode === 'register';
  const isAdmin = mode === 'admin';

  return (
    <div className="w-full max-w-md p-7 sm:p-9 space-y-6 bg-[#070E1C]/65 backdrop-blur-xl rounded-2xl border border-white/15 shadow-2xl">
      <div className="flex items-center justify-center">
        <div className="inline-flex items-center gap-1 p-1 rounded-full bg-slate-900/80 border border-slate-700/70">
          <button
            type="button"
            onClick={() => onModeChange('login')}
            className={`px-4 py-1.5 text-xs font-semibold rounded-full transition-colors cursor-pointer ${
              mode === 'login' ? 'bg-cyan-400 text-slate-950' : 'text-slate-300 hover:text-white'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => onModeChange('register')}
            className={`px-4 py-1.5 text-xs font-semibold rounded-full transition-colors cursor-pointer ${
              isRegister ? 'bg-cyan-400 text-slate-950' : 'text-slate-300 hover:text-white'
            }`}
          >
            Create Account
          </button>
        </div>
      </div>

      <div className="text-center">
        {isAdmin && (
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-cyan-500/15 border border-cyan-400/35 text-xs font-semibold text-cyan-300 mb-3">
            <Shield className="w-3.5 h-3.5" aria-hidden="true" />
            Authorised Recovery Desk
          </div>
        )}
        <h1 className="text-3xl font-display font-extrabold footer-text-glow tracking-tight">
          {isAdmin ? 'Admin Portal Login' : isRegister ? 'Create Campus Account' : 'Welcome Back'}
        </h1>
        <p className="mt-1.5 text-sm text-slate-300">
          {isAdmin
            ? 'Sign in with administrator credentials to verify claims and confirm recoveries.'
            : isRegister
              ? 'Register an account to report and recover lost items.'
              : 'Sign in to submit reports, verify ownership, and track alerts.'}
        </p>
      </div>

      {error && (
        <div role="alert" className="p-3.5 rounded-xl bg-red-950/75 border border-red-700/60 text-sm text-red-200">
          {error}
        </div>
      )}

      {info && (
        <div
          aria-live="polite"
          className="p-3.5 rounded-xl bg-emerald-950/75 border border-emerald-700/60 text-sm text-emerald-100 flex items-start gap-2.5"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{info}</span>
        </div>
      )}

      <form onSubmit={onSubmit} className="space-y-6 pt-1">
        {isRegister && (
          <div className="relative z-0">
            <input
              type="text"
              id="floating_full_name"
              value={fullName}
              onChange={(e) => onFullNameChange(e.target.value)}
              className="block py-2.5 px-0 w-full text-sm text-white bg-transparent border-0 border-b-2 border-slate-500/70 appearance-none focus:outline-none focus:ring-0 focus:border-cyan-400 peer [color-scheme:dark]"
              placeholder=" "
              required
            />
            <label
              htmlFor="floating_full_name"
              className="pointer-events-none absolute text-sm text-slate-300 duration-300 transform -translate-y-6 scale-75 top-3 -z-10 origin-[0] peer-focus:left-0 peer-focus:text-cyan-400 peer-placeholder-shown:scale-100 peer-placeholder-shown:translate-y-0 peer-focus:scale-75 peer-focus:-translate-y-6"
            >
              <User className="inline-block mr-2 -mt-0.5" size={15} />
              Full Name
            </label>
          </div>
        )}



        <div className="relative z-0">
          <input
            type="email"
            id="floating_email"
            value={email}
            onChange={(e) => onEmailChange(e.target.value)}
            className="block py-2.5 px-0 w-full text-sm text-white bg-transparent border-0 border-b-2 border-slate-500/70 appearance-none focus:outline-none focus:ring-0 focus:border-cyan-400 peer [color-scheme:dark]"
            placeholder=" "
            required
          />
          <label
            htmlFor="floating_email"
            className="pointer-events-none absolute text-sm text-slate-300 duration-300 transform -translate-y-6 scale-75 top-3 -z-10 origin-[0] peer-focus:left-0 peer-focus:text-cyan-400 peer-placeholder-shown:scale-100 peer-placeholder-shown:translate-y-0 peer-focus:scale-75 peer-focus:-translate-y-6"
          >
            <Mail className="inline-block mr-2 -mt-0.5" size={15} />
            Email Address
          </label>
        </div>

        <div className="relative z-0">
          <input
            type="password"
            id="floating_password"
            value={password}
            onChange={(e) => onPasswordChange(e.target.value)}
            minLength={6}
            className="block py-2.5 px-0 w-full text-sm text-white bg-transparent border-0 border-b-2 border-slate-500/70 appearance-none focus:outline-none focus:ring-0 focus:border-cyan-400 peer [color-scheme:dark]"
            placeholder=" "
            required
          />
          <label
            htmlFor="floating_password"
            className="pointer-events-none absolute text-sm text-slate-300 duration-300 transform -translate-y-6 scale-75 top-3 -z-10 origin-[0] peer-focus:left-0 peer-focus:text-cyan-400 peer-placeholder-shown:scale-100 peer-placeholder-shown:translate-y-0 peer-focus:scale-75 peer-focus:-translate-y-6"
          >
            <Lock className="inline-block mr-2 -mt-0.5" size={15} />
            Password
          </label>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="group w-full flex items-center justify-center py-3 px-4 bg-cyan-400 hover:bg-cyan-300 disabled:opacity-50 rounded-full text-slate-950 font-bold text-sm focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-offset-slate-950 focus:ring-cyan-400 transition-all duration-300 cursor-pointer"
        >
          {loading
            ? 'Please wait...'
            : isAdmin
              ? 'Sign In to Admin Portal'
              : isRegister
                ? 'Create Account'
                : 'Sign In'}
          <ArrowRight className="ml-2 h-4 w-4 transform group-hover:translate-x-1 transition-transform" />
        </button>
      </form>

      <div className="space-y-3 pt-1">
        <p className="text-center text-xs text-slate-300">
          {isRegister ? 'Already have a campus account? ' : "Don't have an account? "}
          <button
            type="button"
            onClick={() => onModeChange(isRegister ? 'login' : 'register')}
            className="font-semibold text-cyan-400 hover:text-cyan-300 transition cursor-pointer"
          >
            {isRegister ? 'Sign In' : 'Create Account'}
          </button>
        </p>

        <div className="pt-3 border-t border-white/10 flex items-center justify-center">
          <button
            type="button"
            onClick={() => onModeChange(isAdmin ? 'login' : 'admin')}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-300 hover:text-cyan-300 transition cursor-pointer"
          >
            <Shield className="w-3.5 h-3.5 text-cyan-400" aria-hidden="true" />
            {isAdmin ? 'Return to Standard User Sign In' : 'Admin Portal Login'}
          </button>
        </div>
      </div>
    </div>
  );
}
