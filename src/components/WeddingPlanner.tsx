import { Box, Flex, Grid, Image, Switch, Text } from '@chakra-ui/react';
import { useId, useState } from 'react';
import weddingData from '../data/wedding-page.json';
import { gridSrcSet } from '../utils/gridSrcSet';
import CTAButton from './ui/CTAButton';
import Reveal from './ui/Reveal';
import { FOOT_TEXT_SHADOW } from './ui/photoShade';

/**
 * Under the three packages: pick how long the day is and watch it fill in.
 *
 * It replaced five paragraphs (more hours, second photographer, sales tax,
 * travel, booking), which the owner found was too much text in the middle of
 * the page (2026-12-17). Every number comes from wedding-page.json: the
 * packages' own prices plus `rates`, which check-assistant-context.mjs holds to
 * the sentences the assistant quotes.
 */

/** The longest day on the slider. Nothing stops a couple asking for more. */
const MAX_HOURS = 12;

const PACKAGES = weddingData.packages.map((p) => ({
  name: p.name,
  hours: Number(p.coverage.match(/\d+/)?.[0]),
  price: Number(p.price.replace(/[^\d]/g, '')),
}));
const MIN_HOURS = PACKAGES[0].hours;
const { extraHour, salesTax } = weddingData.rates;
const SECOND: Record<string, number | undefined> = weddingData.rates.secondPhotographer;

const money = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`;

/** The package a day of this length starts from, and what it comes to. */
const quoteFor = (hours: number, second: boolean) => {
  const base = [...PACKAGES].reverse().find((p) => p.hours <= hours) ?? PACKAGES[0];
  const extra = hours - base.hours;
  const secondPrice = SECOND[base.name];
  return {
    base,
    extra,
    secondPrice,
    withSecond: second && secondPrice != null,
    total: base.price + extra * extraHour + (second && secondPrice ? secondPrice : 0),
  };
};

type Quote = ReturnType<typeof quoteFor>;
const summaryOf = ({ base, extra, withSecond }: Quote) =>
  `${base.name}${extra > 0 ? ` + ${extra} ${extra === 1 ? 'hour' : 'hours'}` : ''}${withSecond ? ' + second photographer' : ''}`;
const taxOf = ({ total }: Quote) =>
  `In Pennsylvania, ${Math.round(salesTax * 100)}% sales tax adds ${money(total * salesTax)}.`;
const secondOf = ({ secondPrice }: Quote) =>
  secondPrice ? `Two sets of eyes, ${money(secondPrice)} more` : `From ${PACKAGES[1].hours} hours`;

/** Every day the controls can make. */
const EVERY_DAY = Array.from({ length: MAX_HOURS - MIN_HOURS + 1 }, (_, i) => MIN_HOURS + i).flatMap((h) => [
  quoteFor(h, false),
  quoteFor(h, true),
]);

/**
 * A line that is always as tall as its longest version, whatever it says now.
 * Without it the panel grew a line as the slider moved and the photograph
 * beside it grew with it (Alex, 2026-12-17). Every version is laid out in one
 * grid cell, unseen, so it holds at any width and any text size.
 */
const Steady = ({ every, children }: { every: string[]; children: string }) => (
  <Box display="grid" sx={{ '& > *': { gridArea: '1 / 1', minWidth: 0 } }}>
    {[...new Set(every)].map((line) => (
      <Box key={line} aria-hidden="true" visibility="hidden">{line}</Box>
    ))}
    <Box>{children}</Box>
  </Box>
);

/**
 * A typical day, in hours from getting ready. An illustration, not a schedule.
 * `side` is where the name goes, so none of them lands on the curve.
 */
const MOMENTS = [
  { at: 0.7, name: 'Getting ready', side: 'right' },
  { at: 2, name: 'First look', side: 'right' },
  { at: 3.2, name: 'Ceremony', side: 'right' },
  { at: 4.4, name: 'Portraits', side: 'right' },
  { at: 5.6, name: 'Reception', side: 'above' },
  { at: 7.4, name: 'First dance', side: 'above' },
  { at: 9.2, name: 'Party', side: 'left' },
  { at: 11.2, name: 'Last song', side: 'left' },
] as const;
/** The sun is wider than a dot, so the names keep clear of both. */
const SIDE = {
  right: { left: '22px', top: '2px' },
  left: { right: '22px', top: '2px' },
  above: { left: 0, bottom: '22px', transform: 'translateX(-50%)' },
} as const;
/** A short day covers its middle, the ceremony and portraits, not its start. */
const HEART_END = 5.2;
const windowFor = (hours: number) => {
  const end = Math.max(HEART_END, hours);
  return { start: Math.max(0, end - hours), end };
};

/** The day's light, changing as the coverage runs later. */
const LIGHT = [
  { src: '/assets/photos/weddings/outdoor-wedding-ceremony-scenic.webp', until: 5, position: 'center 70%' },
  { src: '/assets/photos/weddings/wedding-kiss-pink-sunset.webp', until: 8, position: 'center 78%' },
  { src: '/assets/photos/weddings/wedding-reception-celebration.webp', until: MAX_HOURS, position: 'center 40%' },
];

/** Where an hour sits on the sun's path, in percent of the picture. */
const onPath = (hour: number) => {
  const t = hour / MAX_HOURS;
  return { x: 5 + 90 * t, y: 80 - 56 * Math.sin(Math.PI * t) };
};
const pathBetween = (from: number, to: number) =>
  Array.from({ length: 49 }, (_, i) => {
    const { x, y } = onPath(from + ((to - from) * i) / 48);
    return `${i ? 'L' : 'M'}${x.toFixed(2)} ${y.toFixed(2)}`;
  }).join(' ');
const WHOLE_DAY = pathBetween(0, MAX_HOURS);

const WeddingPlanner = ({ photoFor }: { photoFor: (packageName: string) => { packagePhoto: string; packageFocus: string } }) => {
  const [hours, setHours] = useState(PACKAGES[1].hours);
  const [second, setSecond] = useState(false);
  const ids = useId();
  const quote = quoteFor(hours, second);
  const { start, end } = windowFor(hours);
  const light = LIGHT.findIndex((l) => hours <= l.until);
  const sun = onPath(end);
  const { withSecond } = quote;

  return (
    <Box>
      <Grid
        templateColumns={{ base: 'minmax(0, 1fr)', lg: 'minmax(0, 1fr) 372px' }}
        bg="white"
        border="1px solid"
        borderColor="brand.accentBorder"
        borderRadius="sm"
        overflow="hidden"
      >
        {/* The day itself. */}
        <Box position="relative" minH={{ base: '300px', md: '440px', lg: '500px' }} bg="#2b2520" overflow="hidden" aria-hidden="true">
          {LIGHT.map((l, i) => (
            <Image
              key={l.src}
              src={l.src}
              srcSet={gridSrcSet(l.src)}
              sizes="(min-width: 62em) 830px, 100vw"
              alt=""
              loading="lazy"
              position="absolute"
              inset={0}
              w="100%"
              h="100%"
              objectFit="cover"
              objectPosition={l.position}
              opacity={i === light ? 1 : 0}
              transition="opacity 1.1s ease"
            />
          ))}
          <Box
            position="absolute"
            inset={0}
            bg="linear-gradient(180deg, rgba(12,9,5,0.52) 0%, rgba(12,9,5,0.42) 46%, rgba(12,9,5,0.2) 74%, rgba(12,9,5,0.42) 100%)"
          />
          <Box
            as="svg"
            position="absolute"
            inset={0}
            w="100%"
            h="100%"
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            fill="none"
          >
            <path d={WHOLE_DAY} stroke="rgba(255,255,255,0.55)" strokeWidth="1" strokeDasharray="2 5" vectorEffect="non-scaling-stroke" />
            <path d={pathBetween(start, end)} stroke="#e9cf95" strokeWidth="3" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          </Box>
          {MOMENTS.map((m, i) => {
            const p = onPath(m.at);
            const on = m.at >= start && m.at <= end;
            return (
              <Box key={m.name} position="absolute" left={`${p.x}%`} top={`${p.y}%`}>
                <Box
                  position="absolute"
                  boxSize={on ? '11px' : '7px'}
                  transform="translate(-50%, -50%)"
                  borderRadius="full"
                  bg={on ? '#e9cf95' : 'whiteAlpha.800'}
                  transition="width 0.4s ease, height 0.4s ease, background 0.4s ease"
                />
                <Text
                  position="absolute"
                  {...SIDE[m.side]}
                  fontFamily="heading"
                  fontSize={{ base: '0.9375rem', md: '1.25rem' }}
                  lineHeight="1.2"
                  whiteSpace="nowrap"
                  color="white"
                  textShadow="0 1px 8px rgba(12,9,5,0.85), 0 0 2px rgba(12,9,5,0.6)"
                  opacity={on ? 1 : 0}
                  transition="opacity 0.4s ease"
                  // A phone has room for every other name.
                  display={{ base: i % 2 ? 'none' : 'block', md: 'block' }}
                >
                  {m.name}
                </Text>
              </Box>
            );
          })}
          {/* The sun, or after dark the moon. */}
          <Box
            position="absolute"
            left={`${sun.x}%`}
            top={`${sun.y}%`}
            boxSize={{ base: '26px', md: '34px' }}
            transform="translate(-50%, -50%)"
            borderRadius="full"
            bg={light === 2 ? '#f4f1ea' : '#ffd98a'}
            boxShadow={light === 2 ? '0 0 30px 8px rgba(244,241,234,0.45)' : '0 0 40px 14px rgba(255,209,120,0.6)'}
            transition="left 0.5s ease, top 0.5s ease, background 0.8s ease, box-shadow 0.8s ease"
          />
          <Text
            position="absolute"
            left={{ base: 5, md: 8 }}
            bottom={{ base: 4, md: 6 }}
            fontFamily="heading"
            fontSize="statementSmall"
            color="white"
            textShadow={FOOT_TEXT_SHADOW}
            sx={{ fontVariantNumeric: 'lining-nums' }}
          >
            {hours} hours of your day
          </Text>
        </Box>

        {/* The controls and the price. */}
        <Flex direction="column" p={{ base: 6, md: 8 }} gap={6}>
          <Box>
            <Text as="h3" textStyle="sectionTitle" m={0}>Shape your day</Text>
            <Text textStyle="bodyCopy" color="gray.600" mt={1}>
              Move the slider to see what it comes to.
            </Text>
          </Box>

          <Box>
            <Flex justify="space-between" align="baseline">
              <Text as="label" htmlFor={`${ids}-hours`} textStyle="fieldLabel">Hours of photography</Text>
              <Text fontFamily="heading" fontSize="1.5rem" lineHeight="1" color="gray.800" sx={{ fontVariantNumeric: 'lining-nums' }}>{hours}</Text>
            </Flex>
            <Box
              as="input"
              type="range"
              id={`${ids}-hours`}
              min={MIN_HOURS}
              max={MAX_HOURS}
              step={1}
              value={hours}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setHours(Number(e.target.value))}
              aria-valuetext={`${hours} hours, from ${money(quote.total)}`}
              w="100%"
              h="44px"
              mt={1}
              cursor="pointer"
              bg="transparent"
              sx={{
                appearance: 'none',
                touchAction: 'pan-y',
                '--fill': `${((hours - MIN_HOURS) / (MAX_HOURS - MIN_HOURS)) * 100}%`,
                '&::-webkit-slider-runnable-track': {
                  height: '4px',
                  borderRadius: '4px',
                  background: 'linear-gradient(90deg, #8a6e35 var(--fill), #e8d9a8 var(--fill))',
                },
                '&::-moz-range-track': { height: '4px', borderRadius: '4px', background: '#e8d9a8' },
                '&::-moz-range-progress': { height: '4px', borderRadius: '4px', background: '#8a6e35' },
                '&::-webkit-slider-thumb': {
                  appearance: 'none',
                  width: '28px',
                  height: '28px',
                  marginTop: '-12px',
                  borderRadius: '50%',
                  background: 'white',
                  border: '2px solid #8a6e35',
                  boxShadow: '0 4px 12px rgba(44,41,37,0.25)',
                },
                '&::-moz-range-thumb': {
                  width: '24px',
                  height: '24px',
                  borderRadius: '50%',
                  background: 'white',
                  border: '2px solid #8a6e35',
                  boxShadow: '0 4px 12px rgba(44,41,37,0.25)',
                },
                '&:focus-visible': { outline: '2px solid #8a6e35', outlineOffset: '4px' },
              }}
            />
          </Box>

          <Flex as="label" htmlFor={`${ids}-second`} justify="space-between" align="center" gap={4} cursor={quote.secondPrice ? 'pointer' : 'default'} userSelect="none" sx={{ WebkitTapHighlightColor: 'transparent', WebkitTouchCallout: 'none' }}>
            <Box>
              <Text textStyle="fieldLabel">Second photographer</Text>
              <Text as="div" fontSize="sm" color="gray.600" mt={0.5}>
                <Steady every={EVERY_DAY.map(secondOf)}>{secondOf(quote)}</Steady>
              </Text>
            </Box>
            <Switch
              id={`${ids}-second`}
              size="lg"
              isChecked={withSecond}
              isDisabled={!quote.secondPrice}
              onChange={(e) => setSecond(e.target.checked)}
              sx={{
                WebkitTapHighlightColor: 'transparent',
                '.chakra-switch__track[data-checked]': { bg: 'brand.chosen' },
                // The ring is for the keyboard only; a click or a tap draws nothing around it.
                '.chakra-switch__track[data-focus]:not([data-focus-visible])': { boxShadow: 'none' },
              }}
            />
          </Flex>

          <Box mt="auto" pt={5} borderTop="1px solid" borderColor="brand.accentBorder">
            <Text
              aria-live="polite"
              fontFamily="heading"
              fontWeight="300"
              fontSize="3.25rem"
              lineHeight="1"
              color="brand.accentText"
              sx={{ fontVariantNumeric: 'lining-nums' }}
            >
              <Box as="span" fontSize="0.45em" mr={2}>from</Box>
              {money(quote.total)}
            </Text>
            <Text as="div" textStyle="bodyCopy" color="gray.700" mt={2}>
              <Steady every={EVERY_DAY.map(summaryOf)}>{summaryOf(quote)}</Steady>
            </Text>
            <Text as="div" fontSize="sm" color="gray.600" mt={1}>
              <Steady every={EVERY_DAY.map(taxOf)}>{taxOf(quote)}</Steady>
            </Text>
            <Box mt={5}>
              <CTAButton
                to={`/contact?package=${encodeURIComponent(quote.base.name)}`}
                state={{
                  ...photoFor(quote.base.name),
                  plan: `about ${hours} hours${withSecond ? ', with a second photographer' : ''}. `,
                }}
                variant="solid"
                size="lg"
                fullWidth
              >
                Ask about this day
              </CTAButton>
            </Box>
          </Box>
        </Flex>
      </Grid>

      <Grid templateColumns={{ base: 'minmax(0, 1fr)', lg: 'repeat(2, minmax(0, 1fr))' }} gap={{ base: 5, md: 6 }} mt={{ base: 5, md: 6 }}>
        <Reveal amount="some" from={{ opacity: 0, y: 24 }} duration={0.7}><Travel /></Reveal>
        <Reveal amount="some" from={{ opacity: 0, y: 24 }} duration={0.7} delay={0.1}><Booking /></Reveal>
      </Grid>
    </Box>
  );
};

const PANEL = {
  bg: 'white',
  border: '1px solid',
  borderColor: 'brand.accentBorder',
  borderRadius: 'sm',
  h: '100%',
  overflow: 'hidden',
} as const;

/** How far she comes, as rings round home. */
function Travel() {
  const rings = [
    { r: 78, label: 'Within about two hours', note: 'Travel is included', y: 152 },
    { r: 138, label: 'Pennsylvania, New Jersey, New York', note: 'Further out is quoted up front', y: 90 },
    { r: 198, label: 'Anywhere else', note: 'Destination weddings get their own quote', y: 30 },
  ];
  return (
    <Flex {...PANEL} direction="column">
      <Box px={{ base: 6, md: 8 }} pt={{ base: 6, md: 8 }}>
        <Text as="h3" textStyle="sectionTitle" m={0}>I come to you</Text>
      </Box>
      <Box position="relative" mt={4} h="248px" overflow="hidden">
        <Box
          as="svg"
          aria-hidden="true"
          position="absolute"
          left="50%"
          bottom={0}
          transform="translateX(-50%)"
          w="480px"
          h="248px"
          viewBox="0 0 480 248"
          fill="none"
          overflow="visible"
          sx={{
            '@keyframes homePulse': { from: { transform: 'scale(1)', opacity: 0.7 }, to: { transform: 'scale(5)', opacity: 0 } },
            '@keyframes planeOver': { from: { transform: 'rotate(-76deg)' }, to: { transform: 'rotate(76deg)' } },
            '.pulse': { transformOrigin: '240px 230px', animation: 'homePulse 3s ease-out infinite' },
            '.plane': { transformOrigin: '240px 230px', animation: 'planeOver 16s ease-in-out infinite alternate' },
            '@media (prefers-reduced-motion: reduce)': { '.pulse, .plane': { animation: 'none' } },
          }}
        >
          <circle cx="240" cy="230" r="78" fill="#f5efe4" />
          {rings.map((ring, i) => (
            <circle key={ring.r} cx="240" cy="230" r={ring.r} stroke="#c9a96e" strokeWidth={i === 0 ? 1.5 : 1} strokeDasharray={i === 0 ? undefined : '3 6'} />
          ))}
          <circle className="pulse" cx="240" cy="230" r="7" fill="#c9a96e" />
          <circle cx="240" cy="230" r="7" fill="#8a6e35" />
          <g className="plane">
            <path transform="translate(240 32) rotate(90) scale(1.15)" d="M0 -12 L2.4 -4 L12 2 V5 L2.4 2.4 L1.8 8 L4.6 10.4 V12.4 L0 11 L-4.6 12.4 V10.4 L-1.8 8 L-2.4 2.4 L-12 5 V2 L-2.4 -4 Z" fill="#8a6e35" />
          </g>
        </Box>
      </Box>
      <Box as="ul" listStyleType="none" m={0} px={{ base: 6, md: 8 }} pb={{ base: 6, md: 8 }} pt={5} borderTop="1px solid" borderColor="brand.accentBorder">
        {rings.map((ring, i) => (
          <Flex as="li" key={ring.label} align="baseline" gap={3} mt={i ? 3 : 0}>
            <Box aria-hidden="true" flex="none" boxSize={`${8 + i * 4}px`} borderRadius="full" border="1.5px solid" borderColor="brand.accentText" bg={i ? 'transparent' : 'brand.accentText'} alignSelf="center" mx={`${4 - i * 2}px`} />
            <Text textStyle="bodyCopy" color="gray.700" lineHeight="1.5">
              <Box as="span" fontWeight="500" color="gray.800">{ring.label}.</Box> {ring.note}.
            </Text>
          </Flex>
        ))}
      </Box>
    </Flex>
  );
}

/** The ringed date, and the three steps that get it there. */
function Booking() {
  const steps = [
    { name: 'Send me the date', note: 'I reply within 24 hours and confirm the price.' },
    { name: 'Sign online', note: 'Your contract waits in your own private portal.' },
    { name: 'Pay the retainer', note: '15%, or $50 if that is more. The date is yours.' },
  ];
  const ringed = 20;
  return (
    <Flex {...PANEL} direction="column">
      <Box px={{ base: 6, md: 8 }} pt={{ base: 6, md: 8 }}>
        <Text as="h3" textStyle="sectionTitle" m={0}>Save your date</Text>
      </Box>
      <Flex mt={4} h="248px" align="center" justify="center" aria-hidden="true">
        <Grid templateColumns="repeat(7, 1fr)" w="320px" rowGap="6px" justifyItems="center" fontFamily="heading" sx={{ fontVariantNumeric: 'lining-nums' }}>
          {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => (
            <Text key={i} textStyle="metaCaption" mr={0} letterSpacing="0" mb={1}>{d}</Text>
          ))}
          {Array.from({ length: 30 }, (_, i) => i + 1).map((day) => (
            <Flex key={day} position="relative" boxSize="32px" align="center" justify="center" fontSize="1.125rem" color={day === ringed ? 'brand.accentText' : 'gray.500'} fontWeight={day === ringed ? '600' : '400'} gridColumnStart={day === 1 ? 2 : undefined}>
              {day}
              {day === ringed && (
                <Box
                  as="svg"
                  position="absolute"
                  inset="-9px"
                  w="50px"
                  h="50px"
                  viewBox="0 0 50 50"
                  fill="none"
                  sx={{
                    '@keyframes ringDate': { '0%, 8%': { strokeDashoffset: 150 }, '34%, 92%': { strokeDashoffset: 0 }, '100%': { strokeDashoffset: -150 } },
                    path: { strokeDasharray: 150, animation: 'ringDate 7s ease-in-out infinite' },
                    '@media (prefers-reduced-motion: reduce)': { path: { animation: 'none' } },
                  }}
                >
                  <path d="M30 5 C13 2 4 14 6 27 C8 41 22 47 34 43 C46 38 47 22 40 12 C35 5 25 4 16 8" stroke="#b8964f" strokeWidth="2.2" strokeLinecap="round" />
                </Box>
              )}
            </Flex>
          ))}
        </Grid>
      </Flex>
      <Box as="ol" listStyleType="none" m={0} px={{ base: 6, md: 8 }} pb={{ base: 6, md: 8 }} pt={5} borderTop="1px solid" borderColor="brand.accentBorder">
        {steps.map((step, i) => (
          <Flex as="li" key={step.name} align="baseline" gap={3} mt={i ? 3 : 0}>
            <Text aria-hidden="true" flex="none" w="16px" fontFamily="heading" fontSize="1.25rem" lineHeight="1" color="brand.accentText" sx={{ fontVariantNumeric: 'lining-nums' }}>{i + 1}</Text>
            <Text textStyle="bodyCopy" color="gray.700" lineHeight="1.5">
              <Box as="span" fontWeight="500" color="gray.800">{step.name}.</Box> {step.note}
            </Text>
          </Flex>
        ))}
      </Box>
    </Flex>
  );
}

export default WeddingPlanner;
