import React, { useState, useEffect, useRef } from 'react';
import {
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
  ScrollView,
  Switch,
  Alert,
  Dimensions,
  Animated,
  SafeAreaView,
  StatusBar,
  Platform,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Svg, {
  Path,
  Circle,
  Defs,
  LinearGradient,
  Stop,
  ClipPath,
  G,
} from 'react-native-svg';

const { width } = Dimensions.get('window');

// Funky font based on platform
const FUNKY_FONT = Platform.select({
  ios: 'Marker Felt',
  android: 'monospace',
  default: 'Courier New',
});

// Custom SVG Cup Painter (Black & White style)
const CupIcon = ({ isFilled }) => {
  return (
    <Svg width="26" height="36" viewBox="0 0 100 130">
      <Path
        d="M10,6 L20,110 C22,123 35,123 50,123 C65,123 78,123 80,110 L90,6 Z"
        fill={isFilled ? '#FFFFFF' : 'transparent'}
        stroke="#FFFFFF"
        strokeWidth="7"
        strokeLinecap="round"
      />
      {isFilled && (
        <Path
          d="M15,24 L85,24"
          stroke="#000000"
          strokeWidth="5"
          strokeLinecap="round"
        />
      )}
    </Svg>
  );
};

export default function App() {
  // Core State
  const [currentGlasses, setCurrentGlasses] = useState(0);
  const [targetGlasses, setTargetGlasses] = useState(8);
  const [intervalMinutes, setIntervalMinutes] = useState(60);
  const [remindersEnabled, setRemindersEnabled] = useState(true);
  const [nextReminderTime, setNextReminderTime] = useState(null);
  
  // Animation State
  const [phase, setPhase] = useState(0);
  const [bubbles, setBubbles] = useState([]);
  const [confetti, setConfetti] = useState([]);
  const [countdownText, setCountdownText] = useState('00:00:00');

  // Slide-down Notification State
  const [showBanner, setShowBanner] = useState(false);
  const [bannerMessage, setBannerMessage] = useState('');
  const bannerAnim = useRef(new Animated.Value(-120)).current;

  // Pulse animation scale
  const pulseScale = useRef(new Animated.Value(1)).current;

  // Load state on mount
  useEffect(() => {
    loadState();
  }, []);

  // Main game / physics loop (runs phase, bubbles, confetti, and countdown)
  useEffect(() => {
    let animId;
    const updatePhysics = () => {
      // 1. Update wave phase
      setPhase((prev) => (prev + 0.04) % (2 * Math.PI));

      // 2. Update bubbles rising
      setBubbles((prevBubbles) => {
        if (prevBubbles.length === 0) return prevBubbles;
        const ratio = Math.min(currentGlasses / targetGlasses, 1.0);
        const waterHeight = 220 * ratio;
        const baseHeight = 220 - waterHeight;

        return prevBubbles
          .map((b) => ({
            ...b,
            y: b.y - b.speed,
            x: b.x + Math.sin(b.y * b.wiggleSpeed) * 1.2,
            opacity: b.opacity - 0.007,
          }))
          .filter((b) => b.y >= baseHeight && b.opacity > 0);
      });

      // 3. Update confetti particles (Monochrome shades)
      setConfetti((prevConfetti) => {
        if (prevConfetti.length === 0) return prevConfetti;
        return prevConfetti
          .map((p) => {
            const nextVy = p.vy + 0.16; // gravity
            const nextVx = p.vx * 0.985; // drag
            return {
              ...p,
              x: p.x + nextVx,
              y: p.y + nextVy,
              vy: nextVy,
              vx: nextVx,
              rotation: p.rotation + p.rotationSpeed,
            };
          })
          .filter((p) => p.y < 850);
      });

      // 4. Update countdown timer
      updateCountdown();

      animId = requestAnimationFrame(updatePhysics);
    };

    animId = requestAnimationFrame(updatePhysics);
    return () => cancelAnimationFrame(animId);
  }, [currentGlasses, targetGlasses, remindersEnabled, nextReminderTime]);

  // Check daily reset periodically
  useEffect(() => {
    const interval = setInterval(checkDailyReset, 15000);
    return () => clearInterval(interval);
  }, []);

  // Async Storage Handlers
  const loadState = async () => {
    try {
      const now = new Date();
      const todayStr = `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;

      const lastResetDate = await AsyncStorage.getItem('last_reset_date');
      let current = 0;

      if (lastResetDate !== todayStr) {
        await AsyncStorage.setItem('current_glasses', '0');
        await AsyncStorage.setItem('last_reset_date', todayStr);
      } else {
        const savedCurrent = await AsyncStorage.getItem('current_glasses');
        current = savedCurrent ? parseInt(savedCurrent, 10) : 0;
      }

      const savedTarget = await AsyncStorage.getItem('target_glasses');
      const savedInterval = await AsyncStorage.getItem('interval_minutes');
      const savedReminders = await AsyncStorage.getItem('reminders_enabled');
      const savedNextReminder = await AsyncStorage.getItem('next_reminder_time');

      setCurrentGlasses(current);
      if (savedTarget) setTargetGlasses(parseInt(savedTarget, 10));
      if (savedInterval) setIntervalMinutes(parseInt(savedInterval, 10));
      if (savedReminders) setRemindersEnabled(savedReminders === 'true');
      
      if (savedNextReminder) {
        setNextReminderTime(new Date(savedNextReminder));
      } else {
        scheduleReminder(savedInterval ? parseInt(savedInterval, 10) : 60);
      }
    } catch (e) {
      console.log('Error loading state', e);
    }
  };

  const saveState = async (newCurrent, newTarget, newInterval, newReminders, newNextReminder) => {
    try {
      const now = new Date();
      const todayStr = `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;

      await AsyncStorage.setItem('current_glasses', newCurrent.toString());
      await AsyncStorage.setItem('target_glasses', newTarget.toString());
      await AsyncStorage.setItem('interval_minutes', newInterval.toString());
      await AsyncStorage.setItem('reminders_enabled', newReminders.toString());
      await AsyncStorage.setItem('last_reset_date', todayStr);
      
      if (newNextReminder) {
        await AsyncStorage.setItem('next_reminder_time', newNextReminder.toISOString());
      } else {
        await AsyncStorage.removeItem('next_reminder_time');
      }
    } catch (e) {
      console.log('Error saving state', e);
    }
  };

  const checkDailyReset = async () => {
    try {
      const now = new Date();
      const todayStr = `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;
      const lastResetDate = await AsyncStorage.getItem('last_reset_date');

      if (lastResetDate && lastResetDate !== todayStr) {
        setCurrentGlasses(0);
        setNextReminderTime(null);
        await saveState(0, targetGlasses, intervalMinutes, remindersEnabled, null);
        scheduleReminder(intervalMinutes);
      }
    } catch (e) {
      console.log(e);
    }
  };

  const scheduleReminder = (minutes) => {
    if (!remindersEnabled) {
      setNextReminderTime(null);
      return;
    }
    const next = new Date(Date.now() + minutes * 60 * 1000);
    setNextReminderTime(next);
    saveState(currentGlasses, targetGlasses, minutes, remindersEnabled, next);
  };

  const updateCountdown = () => {
    if (!remindersEnabled || !nextReminderTime) {
      setCountdownText('OFF');
      return;
    }
    const diff = nextReminderTime - new Date();
    if (diff <= 0) {
      triggerReminderNotification();
      return;
    }

    const hrs = Math.floor(diff / (1000 * 60 * 60)).toString().padLeft(2, '0');
    const mins = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60)).toString().padLeft(2, '0');
    const secs = Math.floor((diff % (1000 * 60)) / 1000).toString().padLeft(2, '0');

    setCountdownText(`${hrs}:${mins}:${secs}`);
  };

  String.prototype.padLeft = function (length, character) {
    return this.length >= length ? this : (new Array(length - this.length + 1).join(character || ' ') + this);
  };

  // Interactions
  const addWater = () => {
    if (currentGlasses >= 15) return;

    // Trigger bounce pulse animation
    Animated.sequence([
      Animated.timing(pulseScale, {
        toValue: 0.95,
        duration: 100,
        useNativeDriver: true,
      }),
      Animated.spring(pulseScale, {
        toValue: 1,
        friction: 4,
        tension: 40,
        useNativeDriver: true,
      }),
    ]).start();

    const nextCurrent = currentGlasses + 1;
    setCurrentGlasses(nextCurrent);
    
    // Auto-reschedule next reminder
    const next = new Date(Date.now() + intervalMinutes * 60 * 1000);
    setNextReminderTime(next);

    saveState(nextCurrent, targetGlasses, intervalMinutes, remindersEnabled, next);

    // Spawn bubbles
    spawnBubbles();

    // Spawn confetti if target reached
    if (nextCurrent === targetGlasses) {
      triggerCelebration();
    }
  };

  const spawnBubbles = () => {
    const list = [];
    for (let i = 0; i < 15; i++) {
      list.push({
        id: Math.random().toString(),
        x: Math.random() * 200,
        y: 200,
        size: Math.random() * 6 + 2,
        speed: Math.random() * 3 + 1.5,
        opacity: Math.random() * 0.6 + 0.4,
        wiggleSpeed: Math.random() * 0.1 + 0.05,
      });
    }
    setBubbles(list);
  };

  const triggerCelebration = () => {
    // Monochrome confetti
    const colors = ['#FFFFFF', '#D1D5DB', '#9CA3AF', '#6B7280', '#E5E7EB'];
    const list = [];
    for (let i = 0; i < 80; i++) {
      list.push({
        id: Math.random().toString(),
        x: Math.random() * (width + 100) - 50,
        y: -20,
        vx: Math.random() * 6 - 3,
        vy: Math.random() * 5 + 3,
        size: Math.random() * 10 + 6,
        color: colors[Math.floor(Math.random() * colors.length)],
        rotation: Math.random() * 2 * Math.PI,
        rotationSpeed: Math.random() * 0.2 - 0.1,
      });
    }
    setConfetti(list);
  };

  const triggerReminderNotification = () => {
    setBannerMessage('💧 TIME FOR WATER! DRINK NOW!');
    setShowBanner(true);
    
    Animated.spring(bannerAnim, {
      toValue: 20,
      useNativeDriver: true,
    }).start();

    scheduleReminder(intervalMinutes);

    setTimeout(() => {
      Animated.timing(bannerAnim, {
        toValue: -120,
        duration: 400,
        useNativeDriver: true,
      }).start(() => setShowBanner(false));
    }, 8000);
  };

  const resetIntake = () => {
    Alert.alert(
      'RESET TODAY?',
      'Do you want to reset today\'s intake back to 0?',
      [
        { text: 'CANCEL', style: 'cancel' },
        {
          text: 'RESET',
          style: 'destructive',
          onPress: async () => {
            setCurrentGlasses(0);
            setNextReminderTime(null);
            await saveState(0, targetGlasses, intervalMinutes, remindersEnabled, null);
            scheduleReminder(intervalMinutes);
          },
        },
      ]
    );
  };

  const getMotivationalQuote = () => {
    const ratio = currentGlasses / targetGlasses;
    if (ratio === 0) return 'DRINK WATER NOW!';
    if (ratio < 0.3) return 'START WAS GOOD, NEED MORE!';
    if (ratio < 0.6) return 'HALF WAY THERE!';
    if (ratio < 1.0) return 'ALMOST DRUNK ENTIRE TARGET!';
    return 'GOAL UNLOCKED! FULL HYDRATION! 🏆';
  };

  // Custom Slider interaction calculator
  const handleSliderTouch = (event) => {
    const x = event.nativeEvent.locationX;
    const sliderWidth = width - 72; // Adjusted for padding
    const pct = Math.max(0, Math.min(1, x / sliderWidth));
    const mins = Math.max(1, Math.round(pct * 180));
    
    setIntervalMinutes(mins);
    const next = remindersEnabled ? new Date(Date.now() + mins * 60 * 1000) : null;
    setNextReminderTime(next);
    saveState(currentGlasses, targetGlasses, mins, remindersEnabled, next);
  };

  // SVG Wave Paths (Black & White style)
  const ratio = Math.min(currentGlasses / targetGlasses, 1.0);
  const baseHeight = 220 * (1 - ratio);

  const points1 = [];
  for (let x = 0; x <= 220; x += 3) {
    const y = baseHeight + Math.sin((x / 220) * 1.5 * 2 * Math.PI + phase) * 10;
    points1.push(`${x},${y}`);
  }
  const wavePath1 = `M0,220 L0,${baseHeight} ${points1.map((p) => 'L' + p).join(' ')} L220,220 Z`;

  const points2 = [];
  for (let x = 0; x <= 220; x += 3) {
    const y = baseHeight + Math.sin((x / 220) * 1.5 * 2 * Math.PI - phase + Math.PI) * 8 + 4;
    points2.push(`${x},${y}`);
  }
  const wavePath2 = `M0,220 L0,${baseHeight} ${points2.map((p) => 'L' + p).join(' ')} L220,220 Z`;

  return (
    <SafeAreaView style={styles.safeContainer}>
      <StatusBar barStyle="light-content" backgroundColor="#000000" />

      <ScrollView contentContainerStyle={styles.scrollContainer} showsVerticalScrollIndicator={false}>
        {/* Header bar */}
        <View style={styles.header}>
          <View>
            <Text style={styles.brandTitle}>H WATER</Text>
          </View>
          <TouchableOpacity style={styles.refreshButton} onPress={resetIntake}>
            <Text style={styles.refreshText}>🔄</Text>
          </TouchableOpacity>
        </View>

        {/* Completion summary card (Neo-brutalist B&W) */}
        <View style={styles.summaryCard}>
          <View style={styles.summaryBadge}>
            <Text style={styles.summaryBadgeIcon}>💧</Text>
          </View>
          <View style={styles.summaryTextSection}>
            <Text style={styles.summaryPercentage}>{Math.round(ratio * 100)}% WET</Text>
            <Text style={styles.summaryQuote}>{getMotivationalQuote()}</Text>
          </View>
        </View>

        {/* Circular Interactive Wave Progress Widget */}
        <Animated.View style={{ transform: [{ scale: pulseScale }], alignSelf: 'center', marginVertical: 20 }}>
          <TouchableOpacity activeOpacity={0.9} onPress={addWater} style={styles.loaderContainer}>
            <View style={styles.circleOuterBorder}>
              <Svg width="220" height="220" viewBox="0 0 220 220">
                <Defs>
                  <ClipPath id="circleClip">
                    <Circle cx="110" cy="110" r="108" />
                  </ClipPath>
                </Defs>

                <G clipPath="url(#circleClip)">
                  {/* Black circle background */}
                  <Circle cx="110" cy="110" r="110" fill="#000000" />

                  {ratio > 0 && (
                    <>
                      {/* Dark grey back wave */}
                      <Path d={wavePath2} fill="rgba(100,100,100,0.5)" />

                      {/* Bubbles */}
                      {bubbles.map((b) => (
                        <Circle
                          key={b.id}
                          cx={b.x}
                          cy={b.y}
                          r={b.size}
                          fill="none"
                          stroke="#000"
                          strokeWidth="1.2"
                          opacity={b.opacity}
                        />
                      ))}

                      {/* White foreground wave */}
                      <Path d={wavePath1} fill="#FFFFFF" />
                    </>
                  )}
                </G>
              </Svg>

              {/* Text labels absolute overlays */}
              <View style={styles.labelsOverlay}>
                <Text style={styles.overlayIcon}>🥛</Text>
                <Text style={[styles.overlayIntake, ratio > 0.45 && styles.textBlack]}>
                  {currentGlasses} / {targetGlasses}
                </Text>
                <Text style={[styles.overlayLabel, ratio > 0.45 && styles.textBlackDim]}>CUPS</Text>
                <View style={[styles.tapToLogBadge, ratio > 0.45 && styles.borderBlack]}>
                  <Text style={[styles.tapToLogText, ratio > 0.45 && styles.textBlack]}>ADD WATER</Text>
                </View>
              </View>
            </View>
          </TouchableOpacity>
        </Animated.View>

        {/* Glasses checklist visual checklist */}
        <View style={styles.glassListCard}>
          <View style={styles.glassListHeader}>
            <Text style={styles.glassListTitle}>TRACKER</Text>
            <Text style={styles.glassListTarget}>Goal: {targetGlasses} Cups</Text>
          </View>
          <View style={styles.glassGrid}>
            {Array.from({ length: targetGlasses }).map((_, i) => (
              <View key={i} style={styles.cupContainer}>
                <CupIcon isFilled={i < currentGlasses} />
              </View>
            ))}
          </View>
        </View>

        {/* INTERACTIVE & SHORT TIMER PANEL (Neo-brutalist B&W) */}
        <TouchableOpacity
          activeOpacity={0.9}
          style={styles.settingsCard}
          onPress={() => {
            setRemindersEnabled(!remindersEnabled);
            const next = !remindersEnabled ? new Date(Date.now() + intervalMinutes * 60 * 1000) : null;
            setNextReminderTime(next);
            saveState(currentGlasses, targetGlasses, intervalMinutes, !remindersEnabled, next);
          }}
        >
          <View style={styles.switchRow}>
            <View style={styles.switchRowTitleSection}>
              <Text style={styles.settingIcon}>⏰</Text>
              <Text style={styles.settingTitle}>
                {remindersEnabled ? `ALARM: ${countdownText}` : 'ALARM: OFF'}
              </Text>
            </View>
            <View style={[styles.timerBadge, remindersEnabled && styles.timerBadgeActive]}>
              <Text style={[styles.timerBadgeText, remindersEnabled && styles.timerBadgeTextActive]}>
                {remindersEnabled ? 'ON' : 'OFF'}
              </Text>
            </View>
          </View>

          {remindersEnabled && (
            <>
              <View style={styles.divider} />
              <View style={styles.sliderInfo}>
                <Text style={styles.sliderLabel}>Interval: {intervalMinutes} min</Text>
                <Text style={styles.sliderHint}>Tap/Drag Line to Change</Text>
              </View>

              {/* Custom fully interactive slider element */}
              <View
                style={styles.sliderTrackContainer}
                onStartShouldSetResponder={() => true}
                onResponderGrant={handleSliderTouch}
                onResponderMove={handleSliderTouch}
              >
                <View style={styles.sliderTrackLine}>
                  {/* Active slider bar */}
                  <View
                    style={[
                      styles.sliderTrackActive,
                      { width: `${(intervalMinutes / 180) * 100}%` },
                    ]}
                  />
                  {/* Slider thumb handle */}
                  <View
                    style={[
                      styles.sliderThumb,
                      { left: `${(intervalMinutes / 180) * 100}%`, transform: [{ translateX: -8 }] },
                    ]}
                  />
                </View>
              </View>
            </>
          )}
        </TouchableOpacity>

        {/* Goal Selector */}
        <View style={styles.goalCard}>
          <Text style={styles.goalLabel}>GOAL TARGET</Text>
          <View style={styles.goalControls}>
            <TouchableOpacity
              style={styles.goalBtn}
              onPress={() => {
                if (targetGlasses > 4) {
                  const nextTarget = targetGlasses - 1;
                  setTargetGlasses(nextTarget);
                  saveState(currentGlasses, nextTarget, intervalMinutes, remindersEnabled, nextReminderTime);
                }
              }}
            >
              <Text style={styles.goalBtnText}>-</Text>
            </TouchableOpacity>
            <Text style={styles.goalTargetText}>{targetGlasses}</Text>
            <TouchableOpacity
              style={styles.goalBtn}
              onPress={() => {
                if (targetGlasses < 15) {
                  const nextTarget = targetGlasses + 1;
                  setTargetGlasses(nextTarget);
                  saveState(currentGlasses, nextTarget, intervalMinutes, remindersEnabled, nextReminderTime);
                }
              }}
            >
              <Text style={styles.goalBtnText}>+</Text>
            </TouchableOpacity>
          </View>
        </View>

        <View style={{ height: 40 }} />
      </ScrollView>

      {/* Slide-Down Notification Banner */}
      {showBanner && (
        <Animated.View style={[styles.notificationBanner, { transform: [{ translateY: bannerAnim }] }]}>
          <Text style={styles.bannerIcon}>💧</Text>
          <Text style={styles.bannerText}>{bannerMessage}</Text>
          <TouchableOpacity onPress={() => setShowBanner(false)} style={styles.bannerCloseBtn}>
            <Text style={styles.bannerCloseText}>✕</Text>
          </TouchableOpacity>
        </Animated.View>
      )}

      {/* Confetti Particle Overlay (Silver / White shades) */}
      {confetti.map((p) => (
        <View
          key={p.id}
          pointerEvents="none"
          style={[
            styles.confettiParticle,
            {
              left: p.x,
              top: p.y,
              width: p.size,
              height: p.size * 0.5,
              backgroundColor: p.color,
              transform: [{ rotate: `${p.rotation}rad` }],
            },
          ]}
        />
      ))}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeContainer: {
    flex: 1,
    backgroundColor: '#000000',
  },
  scrollContainer: {
    paddingHorizontal: 20,
    paddingTop: 10,
  },
  glowShape: {
    position: 'absolute',
    width: 300,
    height: 300,
    borderRadius: 150,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 15,
    marginBottom: 20,
  },
  brandTitle: {
    fontSize: 28,
    fontWeight: 'bold',
    color: '#FFFFFF',
    fontFamily: FUNKY_FONT,
  },
  refreshButton: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  refreshText: {
    fontSize: 16,
  },
  summaryCard: {
    flexDirection: 'row',
    backgroundColor: '#000000',
    borderRadius: 16,
    padding: 16,
    alignItems: 'center',
    borderWidth: 3,
    borderColor: '#FFFFFF',
    shadowColor: '#FFFFFF',
    shadowOffset: { width: 3, height: 3 },
    shadowOpacity: 1,
    shadowRadius: 0,
    elevation: 4,
    marginBottom: 24,
  },
  summaryBadge: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  summaryBadgeIcon: {
    fontSize: 24,
  },
  summaryTextSection: {
    marginLeft: 16,
    flex: 1,
  },
  summaryPercentage: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#FFFFFF',
    fontFamily: FUNKY_FONT,
  },
  summaryQuote: {
    fontSize: 11,
    color: 'rgba(255,255,255,0.7)',
    marginTop: 3,
    fontFamily: FUNKY_FONT,
  },
  loaderContainer: {
    width: 236,
    height: 236,
    borderRadius: 118,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#000000',
    shadowColor: '#FFFFFF',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.2,
    shadowRadius: 15,
    elevation: 8,
  },
  circleOuterBorder: {
    width: 228,
    height: 228,
    borderRadius: 114,
    borderWidth: 4,
    borderColor: '#FFFFFF',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  labelsOverlay: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
    height: '100%',
  },
  overlayIcon: {
    fontSize: 28,
  },
  overlayIntake: {
    fontSize: 34,
    fontWeight: 'bold',
    color: '#FFFFFF',
    fontFamily: FUNKY_FONT,
    marginTop: 2,
  },
  overlayLabel: {
    fontSize: 10,
    fontWeight: 'bold',
    letterSpacing: 2,
    color: 'rgba(255,255,255,0.6)',
    fontFamily: FUNKY_FONT,
    marginTop: 2,
  },
  tapToLogBadge: {
    backgroundColor: 'transparent',
    borderRadius: 20,
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
    paddingHorizontal: 12,
    paddingVertical: 5,
    marginTop: 10,
  },
  borderBlack: {
    borderColor: '#000000',
  },
  tapToLogText: {
    fontSize: 9,
    fontWeight: 'bold',
    color: '#FFFFFF',
    fontFamily: FUNKY_FONT,
  },
  textBlack: {
    color: '#000000',
  },
  textBlackDim: {
    color: 'rgba(0,0,0,0.6)',
  },
  glassListCard: {
    backgroundColor: '#000000',
    borderRadius: 16,
    padding: 16,
    borderWidth: 2,
    borderColor: '#FFFFFF',
    marginBottom: 20,
  },
  glassListHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  glassListTitle: {
    fontSize: 11,
    fontWeight: 'bold',
    letterSpacing: 1.5,
    color: 'rgba(255,255,255,0.6)',
    fontFamily: FUNKY_FONT,
  },
  glassListTarget: {
    fontSize: 11,
    fontWeight: 'bold',
    color: '#FFFFFF',
    fontFamily: FUNKY_FONT,
  },
  glassGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
  },
  cupContainer: {
    margin: 8,
  },
  settingsCard: {
    backgroundColor: '#000000',
    borderRadius: 16,
    padding: 16,
    borderWidth: 2.5,
    borderColor: '#FFFFFF',
    shadowColor: '#FFFFFF',
    shadowOffset: { width: 3, height: 3 },
    shadowOpacity: 1,
    shadowRadius: 0,
    elevation: 4,
    marginBottom: 20,
  },
  switchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  switchRowTitleSection: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  settingIcon: {
    fontSize: 20,
  },
  settingTitle: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#FFFFFF',
    marginLeft: 10,
    fontFamily: FUNKY_FONT,
  },
  divider: {
    height: 1.5,
    backgroundColor: '#FFFFFF',
    marginVertical: 14,
  },
  timerBadge: {
    backgroundColor: 'transparent',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.3)',
  },
  timerBadgeActive: {
    backgroundColor: '#FFFFFF',
    borderColor: '#FFFFFF',
  },
  timerBadgeText: {
    fontSize: 10,
    fontWeight: 'bold',
    color: 'rgba(255,255,255,0.4)',
    fontFamily: FUNKY_FONT,
  },
  timerBadgeTextActive: {
    color: '#000000',
  },
  sliderInfo: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  sliderLabel: {
    fontSize: 11,
    color: '#FFFFFF',
    fontFamily: FUNKY_FONT,
  },
  sliderHint: {
    fontSize: 9,
    color: 'rgba(255,255,255,0.4)',
    fontFamily: FUNKY_FONT,
  },
  sliderTrackContainer: {
    height: 30,
    justifyContent: 'center',
  },
  sliderTrackLine: {
    height: 5,
    backgroundColor: 'rgba(255,255,255,0.15)',
    borderRadius: 2,
    position: 'relative',
  },
  sliderTrackActive: {
    height: '100%',
    backgroundColor: '#FFFFFF',
    borderRadius: 2,
  },
  sliderThumb: {
    position: 'absolute',
    top: -5,
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
    borderWidth: 2,
    borderColor: '#000000',
  },
  goalCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#000000',
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  goalLabel: {
    fontSize: 12,
    fontWeight: 'bold',
    color: '#FFFFFF',
    fontFamily: FUNKY_FONT,
  },
  goalControls: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  goalBtn: {
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
  },
  goalBtnText: {
    fontSize: 16,
    color: '#FFFFFF',
    fontWeight: 'bold',
  },
  goalTargetText: {
    marginHorizontal: 14,
    fontSize: 16,
    fontWeight: 'bold',
    color: '#FFFFFF',
    fontFamily: FUNKY_FONT,
  },
  notificationBanner: {
    position: 'absolute',
    left: 16,
    right: 16,
    padding: 16,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 2.5,
    borderColor: '#000000',
    shadowColor: '#FFFFFF',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.2,
    shadowRadius: 10,
    elevation: 8,
  },
  bannerIcon: {
    fontSize: 24,
  },
  bannerText: {
    flex: 1,
    color: '#000000',
    fontSize: 12,
    fontWeight: 'bold',
    marginLeft: 12,
    fontFamily: FUNKY_FONT,
  },
  bannerCloseBtn: {
    padding: 6,
  },
  bannerCloseText: {
    color: '#000000',
    fontSize: 14,
    fontWeight: 'bold',
  },
  confettiParticle: {
    position: 'absolute',
    borderRadius: 1,
  },
});
