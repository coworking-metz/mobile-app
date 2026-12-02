import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  interpolate,
  useAnimatedReaction,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Line, Polygon, Polyline, Rect } from 'react-native-svg';
import { scheduleOnRN } from 'react-native-worklets';
import tw from 'twrnc';
import type LottieView from 'lottie-react-native';
import LockUnlockAnimation from '@/components/Animations/LockUnlockAnimation';
import DurationGauge from '@/components/DurationGauge';
import { theme } from '@/helpers/colors';
import { CommutingMode } from '@/helpers/commute';

// Pedestrian entrance, redrawn from the coworking access map with Google Maps colors.
const MAP_WIDTH = 320;
const MAP_HEIGHT = 160;
const AVENUE_Y = 125; // Avenue de Blida runs below this line
const BUILDINGS = [
  `-5,75 42,75 42,${AVENUE_Y} -5,${AVENUE_Y}`,
  // Admin
  '155,-5 155,30 255,30 255,95 325,95 325,-5',
];
const WALLS = [
  `-5,75 42,75 42,${AVENUE_Y} 155,${AVENUE_Y} 130,98`,
  `158,62 220,${AVENUE_Y} 325,${AVENUE_Y}`,
  '155,-5 155,30 255,30 255,95 325,95',
];
const GATE_LINE = { x1: 150, y1: 58, x2: 122, y2: 88 };
const DOORBELL = { x: 128, y: 95 };
const GATE = { x: 136, y: 73 };
const GATE_POSITION = {
  left: `${(GATE.x / MAP_WIDTH) * 100}%`,
  top: `${(GATE.y / MAP_HEIGHT) * 100}%`,
} as const;

// Entering: bottom-right edge → up the entrance → through the gate → across the courtyard.
// Exiting walks the same waypoints in reverse.
// Each loop jitters waypoints by up to dx/dy: loose off-frame, tight inside the entrance.
const WAYPOINTS = [
  { x: 290, y: 185, dx: 25, dy: 0 },
  { x: 232, y: 148, dx: 8, dy: 6 },
  { x: 195, y: 130, dx: 5, dy: 4 },
  { x: 165, y: 102, dx: 4, dy: 4 },
  { x: 140, y: 76, dx: 4, dy: 4 },
  { x: 105, y: 42, dx: 10, dy: 8 },
  { x: 40, y: -20, dx: 25, dy: 0 },
];
const GATE_WAYPOINT_INDEX = 4;
const SAMPLES_PER_SEGMENT = 12;
// Beacon range drawn around the gate, in map units: only cyclists unlock on first detection,
// other modes wait until close (see services/beacon.ts).
const RANGE_BY_COMMUTING_MODE: Record<CommutingMode, number> = {
  [CommutingMode.ON_FOOT]: 36,
  [CommutingMode.CYCLING]: 48,
  [CommutingMode.DRIVING]: 36,
};

const WALK_MS = 6_500;
const PAUSE_MS = 1_500;
// Each unlock opens the gate for 3s; longer durations chain several unlocks.
const UNLOCK_INTERVAL_MS = 3_000;
// Time is sped up in the demo: one 3s unlock plays in 1.5s.
const UNLOCK_STEP_MS = 1_500;
const SLOWDOWN_WIDTH = 30;

const randomBetween = (min: number, max: number) => min + Math.random() * (max - min);

// Catmull-Rom smoothing, sampled with cumulative distance so speed stays even along curves.
const buildPath = (waypoints: { x: number; y: number }[], gateIndex: number) => {
  const xs: number[] = [];
  const ys: number[] = [];
  const distances: number[] = [];
  let gateDistance = 0;
  const point = (i: number) => waypoints[Math.max(0, Math.min(waypoints.length - 1, i))];

  for (let i = 0; i < waypoints.length - 1; i++) {
    const [p0, p1, p2, p3] = [point(i - 1), point(i), point(i + 1), point(i + 2)];
    for (let s = 0; s < SAMPLES_PER_SEGMENT; s++) {
      const t = s / SAMPLES_PER_SEGMENT;
      const curve = (a: number, b: number, c: number, d: number) =>
        0.5 *
        (2 * b +
          (c - a) * t +
          (2 * a - 5 * b + 4 * c - d) * t ** 2 +
          (3 * b - a - 3 * c + d) * t ** 3);
      const x = curve(p0.x, p1.x, p2.x, p3.x);
      const y = curve(p0.y, p1.y, p2.y, p3.y);
      const previous = xs.length - 1;
      distances.push(
        previous < 0 ? 0 : distances[previous] + Math.hypot(x - xs[previous], y - ys[previous]),
      );
      xs.push(x);
      ys.push(y);
      if (i === gateIndex && s === 0) gateDistance = distances[distances.length - 1];
    }
  }
  const last = waypoints[waypoints.length - 1];
  distances.push(
    distances[distances.length - 1] + Math.hypot(last.x - xs.at(-1)!, last.y - ys.at(-1)!),
  );
  xs.push(last.x);
  ys.push(last.y);

  return {
    xs: xs.map((x) => (x / MAP_WIDTH) * 100),
    ys: ys.map((y) => (y / MAP_HEIGHT) * 100),
    distances,
    gateDistance,
  };
};

// One randomized walk: path, pace and how much the walker slows down near the gate.
const buildWalk = (isExiting: boolean) => {
  const waypoints = WAYPOINTS.map(({ x, y, dx, dy }) => ({
    x: x + randomBetween(-dx, dx),
    y: y + randomBetween(-dy, dy),
  }));
  const path = isExiting
    ? buildPath(waypoints.reverse(), WAYPOINTS.length - 1 - GATE_WAYPOINT_INDEX)
    : buildPath(waypoints, GATE_WAYPOINT_INDEX);
  const walkMs = WALK_MS * randomBetween(0.85, 1.15);
  const slowdown = randomBetween(0.5, 0.7);
  // Gait: two slow speed waves with random phases so the pace never feels mechanical.
  const [paceA, paceB] = [randomBetween(0, 2 * Math.PI), randomBetween(0, 2 * Math.PI)];
  const speed = (d: number) =>
    (1 - slowdown * Math.exp(-(((d - path.gateDistance) / SLOWDOWN_WIDTH) ** 2))) *
    (1 + 0.12 * Math.sin(d / 25 + paceA) + 0.06 * Math.sin(d / 9 + paceB));
  const times = [0];
  for (let i = 1; i < path.distances.length; i++) {
    const [d0, d1] = [path.distances[i - 1], path.distances[i]];
    times.push(times[i - 1] + (d1 - d0) / speed((d0 + d1) / 2));
  }
  const total = times[times.length - 1];
  const timeline = times.map((t) => (t / total) * walkMs);

  // Side-to-side sway along the path normal, like a person drifting while walking.
  const sway = randomBetween(1, 2.2);
  const swayLength = randomBetween(14, 22);
  const swayPhase = randomBetween(0, 2 * Math.PI);
  const toX = (x: number) => (x * MAP_WIDTH) / 100;
  const toY = (y: number) => (y * MAP_HEIGHT) / 100;
  const xs = [...path.xs];
  const ys = [...path.ys];
  for (let i = 0; i < xs.length; i++) {
    const [a, b] = [Math.max(i - 1, 0), Math.min(i + 1, xs.length - 1)];
    const tx = toX(path.xs[b]) - toX(path.xs[a]);
    const ty = toY(path.ys[b]) - toY(path.ys[a]);
    const length = Math.hypot(tx, ty) || 1;
    const offset = sway * Math.sin(path.distances[i] / swayLength + swayPhase);
    xs[i] += ((-ty / length) * offset * 100) / MAP_WIDTH;
    ys[i] += ((tx / length) * offset * 100) / MAP_HEIGHT;
  }

  return {
    ...path,
    isExiting,
    xs,
    ys,
    timeline,
    walkMs,
    routePoints: xs
      .map((x, i) => `${(x * MAP_WIDTH) / 100},${(ys[i] * MAP_HEIGHT) / 100}`)
      .join(' '),
  };
};

// Google Maps palettes.
const COLORS = {
  light: {
    ground: '#F1F3F4',
    building: '#E8EAED',
    wall: '#9AA0A6',
  },
  dark: {
    ground: '#202124',
    building: '#2D2F33',
    wall: '#5F6368',
  },
};
const GOOGLE_BLUE = '#4285F4';
const GOOGLE_BLUE_ACCURACY = 'rgba(66, 133, 244, 0.15)';

const GateApproachAnimation = ({
  unlockDurationInMs,
  commutingMode,
  style,
  accessibilityLabel,
}: {
  unlockDurationInMs: number;
  commutingMode: CommutingMode;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}) => {
  const isDark = tw.prefixMatch('dark');
  const colors = isDark ? COLORS.dark : COLORS.light;
  const reducedMotion = useReducedMotion();
  const animation = useRef<LottieView>(null);
  const unlockCount = Math.round(unlockDurationInMs / UNLOCK_INTERVAL_MS);
  const range = RANGE_BY_COMMUTING_MODE[commutingMode];
  // Index of the ongoing 3s unlock: -1 before the first one, ≥ unlockCount once relocked.
  const [unlockIndex, setUnlockIndex] = useState<number | null>(null);
  const isUnlocked = unlockIndex !== null && unlockIndex >= 0 && unlockIndex < unlockCount;
  // A square is consumed once its 3s window ends, so the last one empties as the lock closes.
  const usedUnlocks = Math.min(Math.max(unlockIndex ?? 0, 0), unlockCount);

  const [walk, setWalk] = useState(() => buildWalk(false));
  // Alternates entering and leaving the coworking.
  const nextWalk = useCallback(() => setWalk((previous) => buildWalk(!previous.isExiting)), []);
  const unlockStartMs = interpolate(walk.gateDistance - range, walk.distances, walk.timeline);
  // Reduced motion freeze frame: inside the range, clear of the lock badge.
  const reducedMotionMs = interpolate(
    walk.gateDistance - Math.max(range * 0.7, 26),
    walk.distances,
    walk.timeline,
  );

  const elapsed = useSharedValue(0);
  const animatedRange = useSharedValue(range);

  useEffect(() => {
    animatedRange.value = reducedMotion
      ? range
      : withTiming(range, { duration: 400, easing: Easing.inOut(Easing.cubic) });
  }, [range, reducedMotion]);

  const rangeStyle = useAnimatedStyle(() => ({
    left: `${((GATE.x - animatedRange.value) / MAP_WIDTH) * 100}%`,
    top: `${((GATE.y - animatedRange.value) / MAP_HEIGHT) * 100}%`,
    width: `${((animatedRange.value * 2) / MAP_WIDTH) * 100}%`,
    aspectRatio: 1,
  }));
  const pulse = useSharedValue(0);
  const beacon = useSharedValue(0);

  useEffect(() => {
    if (reducedMotion) return;
    pulse.value = withRepeat(
      withTiming(1, { duration: 1_500, easing: Easing.out(Easing.quad) }),
      -1,
    );
    beacon.value = withRepeat(
      withTiming(1, { duration: 2_000, easing: Easing.out(Easing.cubic) }),
      -1,
    );
  }, [reducedMotion]);

  // Plays one walk, then draws a new random one.
  useEffect(() => {
    if (reducedMotion) {
      elapsed.value = reducedMotionMs;
      return;
    }
    const cycleMs = Math.max(walk.walkMs, unlockStartMs + unlockCount * UNLOCK_STEP_MS) + PAUSE_MS;
    elapsed.value = 0;
    elapsed.value = withTiming(
      cycleMs,
      { duration: cycleMs, easing: Easing.linear },
      (finished) => {
        if (finished) scheduleOnRN(nextWalk);
      },
    );
  }, [walk, reducedMotion, unlockCount, unlockStartMs]);

  useAnimatedReaction(
    () => Math.max(Math.floor((elapsed.value - unlockStartMs) / UNLOCK_STEP_MS), -1),
    (index, previous) => {
      if (index !== previous) {
        scheduleOnRN(setUnlockIndex, index);
      }
    },
    [elapsed, unlockStartMs],
  );

  // Stays open across chained unlocks, closes once the last one ends.
  useEffect(() => {
    if (reducedMotion || unlockIndex === null || unlockIndex < 0) return;
    if (isUnlocked) {
      animation.current?.play(100, 150);
    } else {
      animation.current?.play(260, 300);
    }
  }, [isUnlocked]);

  const dotStyle = useAnimatedStyle(() => {
    const distance = interpolate(elapsed.value, walk.timeline, walk.distances, 'clamp');
    return {
      left: `${interpolate(distance, walk.distances, walk.xs, 'clamp')}%`,
      top: `${interpolate(distance, walk.distances, walk.ys, 'clamp')}%`,
    };
  }, [walk]);

  const haloStyle = useAnimatedStyle(() => ({
    opacity: interpolate(pulse.value, [0, 1], [0.35, 0]),
    transform: [{ scale: interpolate(pulse.value, [0, 1], [1, 3]) }],
  }));

  // Wave emitted by the beacon, fading out at the edge of its detection range.
  const beaconWaveStyle = useAnimatedStyle(() => ({
    opacity: interpolate(beacon.value, [0, 1], [0.6, 0]),
    transform: [{ scale: interpolate(beacon.value, [0, 1], [0.3, 1]) }],
  }));

  return (
    <View
      accessible
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="image"
      style={[
        tw`relative w-full overflow-hidden rounded-2xl`,
        { aspectRatio: MAP_WIDTH / MAP_HEIGHT, backgroundColor: colors.ground },
        style,
      ]}>
      <Svg height="100%" viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`} width="100%">
        {BUILDINGS.map((points) => (
          <Polygon fill={colors.building} key={points} points={points} />
        ))}
        {reducedMotion && (
          <Polyline
            fill="none"
            points={walk.routePoints}
            stroke={GOOGLE_BLUE}
            strokeDasharray="0 7"
            strokeLinecap="round"
            strokeOpacity={0.6}
            strokeWidth={4}
          />
        )}
        {WALLS.map((points) => (
          <Polyline
            fill="none"
            key={points}
            points={points}
            stroke={colors.wall}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={3}
          />
        ))}
        <Line {...GATE_LINE} stroke={colors.wall} strokeDasharray="5 4" strokeWidth={3} />
        <Rect
          fill={colors.building}
          height={6}
          origin={`${DOORBELL.x}, ${DOORBELL.y}`}
          rotation={45}
          stroke={colors.wall}
          strokeWidth={2}
          width={6}
          x={DOORBELL.x - 3}
          y={DOORBELL.y - 3}
        />
      </Svg>

      <Animated.View
        style={[tw`absolute rounded-full border border-amber-400/50 bg-amber-400/10`, rangeStyle]}
      />
      {!reducedMotion && (
        <Animated.View
          style={[tw`absolute rounded-full border-2 border-amber-400`, rangeStyle, beaconWaveStyle]}
        />
      )}

      <Animated.View style={[tw`absolute -ml-2 -mt-2 size-4`, dotStyle]}>
        <View
          style={[tw`absolute -inset-3 rounded-full`, { backgroundColor: GOOGLE_BLUE_ACCURACY }]}
        />
        <Animated.View
          style={[tw`absolute inset-0 rounded-full`, { backgroundColor: GOOGLE_BLUE }, haloStyle]}
        />
        <View
          style={[
            tw`size-full rounded-full border-2 border-white shadow-md`,
            { backgroundColor: GOOGLE_BLUE },
          ]}
        />
      </Animated.View>
      <View
        style={[
          tw`absolute ml-[-22px] mt-[-22px] rounded-full border-2 border-white bg-gray-300 p-1.5 opacity-85 shadow-md dark:border-zinc-900 dark:bg-zinc-700`,
          GATE_POSITION,
          !!isUnlocked && {
            backgroundColor: isDark ? tw.color('yellow-600') : theme.meatBrown,
          },
        ]}>
        <LockUnlockAnimation
          ref={animation}
          autoPlay={false}
          color={isDark ? tw.color('gray-200') : tw.color('gray-700')}
          loop={false}
          // Reduced motion: frozen on the unlocked frame instead of playing.
          progress={reducedMotion ? 0.5 : 0}
          style={tw`size-7`}
        />
      </View>
      <View style={[tw`absolute ml-[-40px] mt-[-42px] w-20 items-center`, GATE_POSITION]}>
        <View style={tw`rounded-full bg-white px-1.5 py-1 shadow-sm dark:bg-zinc-900`}>
          <DurationGauge
            active={isUnlocked}
            count={unlockCount}
            filled={unlockCount - usedUnlocks}
          />
        </View>
      </View>
    </View>
  );
};

export default GateApproachAnimation;
