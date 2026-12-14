// Shared GLSL for the wet road and canal water. Recovered from the built bundle.
export const surfaceVertex = /* glsl */ `
  uniform mat4 uReflectionMatrix;
  varying vec3 vWorld;
  varying vec4 vReflection;

  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    vReflection = uReflectionMatrix * world;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const reflection = /* glsl */ `
  uniform sampler2D uReflection;
  uniform float uReflectionReady;
  varying vec3 vWorld;
  varying vec4 vReflection;

  vec2 reflectionUv() {
    return vReflection.xy / max(vReflection.w, 0.001);
  }

  float coverage(vec2 uv) {
    vec2 edge = min(uv, 1.0 - uv);
    return uReflectionReady * smoothstep(0.006, 0.045, min(edge.x, edge.y))
      * step(0.001, vReflection.w);
  }
`;

const environment = /* glsl */ `
  uniform float uTime;
  uniform float uNight;
  uniform float uWetness;
  uniform float uRain;
  uniform float uHaze;
  uniform vec3 uBase;
  uniform vec3 uFog;
  uniform vec3 uAmbient;
  uniform vec3 uSunColor;
  uniform vec3 uMoonColor;
  uniform vec3 uSunDir;
  uniform vec3 uMoonDir;

  vec3 distanceFog(vec3 color, float distanceToEye, float density) {
    float d = distanceToEye * density * (1.0 + 0.85 * uHaze);
    return mix(color, uFog, 1.0 - exp(-d * d));
  }
`;

const valueNoise = /* glsl */ `
  float hash21(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 s = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), s.x),
      mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), s.x), s.y);
  }
`;

export const roadFragment = /* glsl */ `
  ${reflection}
  ${environment}
  ${valueNoise}

  void main() {
    vec2 p = vWorld.xz;
    vec3 toEye = cameraPosition - vWorld;
    float eyeDistance = length(toEye);
    vec3 V = toEye / max(eyeDistance, 0.001);
    float facing = max(V.y, 0.0);
    float wet = smoothstep(0.16, 1.0, uWetness);

    // Patchy drainage at several scales, not a repeated puddle tile.
    vec2 q = p * vec2(0.54, 0.92);
    float large = noise(q + 12.7);
    float broken = 0.59 * large + 0.28 * noise(q * 2.17 - 7.4)
      + 0.13 * noise(q * 5.23 + 1.8);
    float threshold = mix(0.70, 0.48, wet);
    float softness = mix(0.15, 0.065, wet);
    float puddle = smoothstep(threshold - softness, threshold + softness, broken);

    float trackDist = abs(abs(mod(abs(p.y), 2.3) - 1.15) - 0.59);
    float tireTrack = (1.0 - smoothstep(0.07, 0.24, trackDist)) * mix(0.35, 0.85, large);
    float grainFade = 1.0 - smoothstep(0.45, 1.35, max(fwidth(p.x), fwidth(p.y)) * 24.0);
    float grain = (noise(p * 24.0) - 0.5) * grainFade;
    float aggregate = 0.83 + 0.34 * large + grain * 0.34 - tireTrack * 0.20;
    float directLight = 1.0 - 0.38 * clamp(uHaze + uRain * 0.4, 0.0, 1.0);
    vec3 light = vec3(mix(1.06, 0.67, uNight)) + uAmbient * 0.80
      + directLight * (uSunColor * max(uSunDir.y, 0.0) * (1.0 - uNight) * 1.75
        + uMoonColor * max(uMoonDir.y, 0.0) * uNight * 0.23);
    vec3 asphalt = (uBase * light + uAmbient * mix(0.024, 0.006, uNight))
      * aggregate * (1.0 - wet * (0.11 + 0.21 * puddle));

    // Runoff and rough aggregate smear reflection vertically, leaving relatively
    // intact sign cores in pooled water. Noise lives in world space during orbit.
    float runoff = noise(p * vec2(5.9, 0.37) + vec2(0.0, uTime * 0.12 * uRain));
    float fineRunoff = noise(p * vec2(2.8, 3.7) + vec2(uTime * 0.26, -uTime * 0.63));
    float roughness = mix(1.0, 0.29, puddle * wet);
    vec2 uv = reflectionUv() + vec2(runoff - 0.5, fineRunoff - 0.5 + grain * 0.30)
      * vec2(0.014, 0.024) * roughness * mix(0.63, 1.0, uRain);
    vec2 smear = vec2(0.0016, 0.021) * roughness * (0.57 + runoff * 0.86);
    vec3 reflected = texture2D(uReflection, uv).rgb * 0.56
      + (texture2D(uReflection, uv - smear).rgb + texture2D(uReflection, uv + smear).rgb) * 0.22;

    float fresnel = pow(1.0 - facing, 2.5);
    float filmStrength = mix(0.043, 0.33, wet);
    float poolStrength = mix(0.13, 0.93, wet);
    float weight = mix(filmStrength, poolStrength, puddle) * mix(0.22, 1.0, fresnel)
      * mix(0.74, 1.0, runoff) * smoothstep(0.035, 0.16, facing) * coverage(uv);
    vec3 color = asphalt * (1.0 - weight * 0.43) + reflected * weight;
    gl_FragColor = vec4(distanceFog(color, eyeDistance, 0.009), 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export const waterFragment = /* glsl */ `
  ${reflection}
  ${environment}

  uniform sampler2D uWaves;
  uniform vec4 uWaveBounds; // xMin, zMin, xMax, zMax
  uniform vec2 uWaveSize;
  uniform float uQuayZ;

  vec3 waveAt(vec2 p) {
    vec2 outside = min(p - uWaveBounds.xy, uWaveBounds.zw - p);
    float rim = min(outside.x, outside.y);
    if (rim <= 0.0) return vec3(0.0);

    // Rust samples are cell-centered, with row zero at the quay (no flipY).
    vec2 samplesPerMetre = uWaveSize / (uWaveBounds.zw - uWaveBounds.xy);
    vec2 cell = clamp((p - uWaveBounds.xy) * samplesPerMetre - 0.5,
      vec2(0.0), uWaveSize - 1.0);
    vec2 i = floor(cell);
    vec2 f = cell - i;
    vec2 uv0 = (i + 0.5) / uWaveSize;
    vec2 uv1 = (min(i + 1.0, uWaveSize - 1.0) + 0.5) / uWaveSize;
    float a = texture2D(uWaves, uv0).r;
    float b = texture2D(uWaves, vec2(uv1.x, uv0.y)).r;
    float c = texture2D(uWaves, vec2(uv0.x, uv1.y)).r;
    float d = texture2D(uWaves, uv1).r;
    float height = mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
    // Analytical slope of the same bilinear patch; fade only the absorptive rim.
    vec2 slope = vec2(mix(b - a, d - c, f.y), mix(c - a, d - b, f.x)) * samplesPerMetre;
    return vec3(height, slope) * smoothstep(0.0, 0.75, rim);
  }

  void main() {
    vec2 p = vWorld.xz;
    vec3 toEye = cameraPosition - vWorld;
    float eyeDistance = length(toEye);
    vec3 V = toEye / max(eyeDistance, 0.001);
    float facing = max(V.y, 0.0);
    vec3 wave = waveAt(p);

    // Overlapping travelling capillary ripples rather than regular caustics.
    float a = sin(dot(p, vec2(1.25, 4.8)) + uTime * 2.7 + sin(p.x * 0.60) * 1.4);
    float b = sin(dot(p, vec2(-2.7, 2.3)) - uTime * 2.05 + sin(p.y * 0.49) * 1.3);
    float c = sin(dot(p, vec2(5.5, 10.7)) + uTime * 4.2 + b * 0.90);
    float rippleFade = 1.0 - smoothstep(0.20, 0.65, max(fwidth(p.x), fwidth(p.y)));
    vec2 capillary = vec2(a * 0.38 + b * 0.62, a * 0.78 - b * 0.28 + c * 0.25)
      * mix(0.022, 0.048, uRain) * rippleFade;
    float slope2 = dot(wave.yz, wave.yz);
    vec2 slope = wave.yz * (0.65 / (1.0 + 1.8 * slope2)) + capillary;
    vec2 eyeXZ = V.xz / max(length(V.xz), 0.001);
    vec2 across = vec2(eyeXZ.y, -eyeXZ.x);
    vec2 distortion = vec2(dot(slope, across) * 0.026,
      dot(slope, eyeXZ) * 0.036 + wave.x * 0.006);
    vec2 uv = reflectionUv() + distortion;
    // Soft vertical wet smear: two extra taps keep inverted windows painterly.
    vec3 reflected = texture2D(uReflection, clamp(uv, 0.0, 1.0)).rgb * 0.56
      + texture2D(uReflection, clamp(uv + vec2(0.0, 0.0075), 0.0, 1.0)).rgb * 0.24
      + texture2D(uReflection, clamp(uv - vec2(0.0015, 0.016), 0.0, 1.0)).rgb * 0.20;
    float fresnel = pow(1.0 - facing, 2.45);
    float reflectionWeight = mix(0.4, 0.9, fresnel) * coverage(uv);

    float bank = max(p.y - uQuayZ, 0.0);
    float depth = smoothstep(0.0, 1.45, bank);
    vec3 ink = uBase * mix(0.94, 0.66, depth) * mix(1.62, 0.96, uNight)
      + uAmbient * mix(0.060, 0.020, uNight);
    vec3 color = mix(ink, reflected * vec3(0.97, 1.0, 1.04) * 1.1, reflectionWeight);
    color *= mix(0.78, 1.0, smoothstep(0.015, 0.62, bank));
    color += (uBase * 0.43 + uAmbient * 0.09) * (1.0 - smoothstep(0.045, 0.25, bank))
      * smoothstep(0.18, 0.91, a * 0.68 + c * 0.32);

    vec3 N = normalize(vec3(-slope.x, 1.0, -slope.y));
    vec3 H = normalize(V + mix(uSunDir, uMoonDir, uNight));
    float crest = smoothstep(0.0025, 0.22, slope2);
    float specular = pow(max(dot(N, H), 0.0), 70.0) * (0.12 + 0.88 * crest);
    vec3 light = mix(uSunColor * 0.31, uMoonColor * 0.12, uNight);
    color += light * (specular + crest * (0.036 + 0.030 * a));

    gl_FragColor = vec4(distanceFog(color, eyeDistance, 0.012), 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export const ringVertex = /* glsl */ `
  varying vec2 vLocal;
  varying vec2 vXZ;

  void main() {
    vLocal = position.xy;
    vec4 world = modelMatrix * vec4(position, 1.0);
    vXZ = world.xz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

export const ringFragment = /* glsl */ `
  uniform vec3 uAccent;
  uniform float uOpacity;
  uniform vec4 uCanal; // xMin, zMin, xMax, zMax
  varying vec2 vLocal;
  varying vec2 vXZ;

  void main() {
    float r = length(vLocal);
    float ring = smoothstep(0.9, 0.955, r) * (1.0 - smoothstep(0.965, 1.0, r));
    vec2 edge = min(vXZ - uCanal.xy, uCanal.zw - vXZ);
    float bank = smoothstep(0.0, 0.30, min(edge.x, edge.y));
    gl_FragColor = vec4(uAccent, uOpacity * ring * bank);
    #include <colorspace_fragment>
  }
`;
