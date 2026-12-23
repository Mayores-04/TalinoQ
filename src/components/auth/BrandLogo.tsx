import { Image, Text, View } from 'react-native';

type BrandLogoProps = {
  compact?: boolean;
  showMascot?: boolean;
};

export function BrandLogo({ compact = false, showMascot = true }: BrandLogoProps) {
  return (
    <View className="items-center gap-3">
      {showMascot ? (
        <View
          className={
            compact
              ? 'h-16 w-16 items-center justify-center bg-white'
              : 'h-36 w-36 items-center justify-center bg-white'
          }>
          <Image
            source={require('../../../assets/LightModeAppLogo.png')}
            // Web sets the image's natural size inline, which overrides size classes.
            style={compact ? { height: 56, width: 56 } : { height: 112, width: 112 }}
            resizeMode="contain"
          />
        </View>
      ) : null}
      <Text
        className={
          compact
            ? 'text-center text-base font-extrabold text-teal-950'
            : 'text-center text-2xl font-extrabold text-teal-950'
        }>
        TalinoQ
      </Text>
    </View>
  );
}

export function HorizontalLogo() {
  return (
    <View className="h-[58px] w-[72px] items-center justify-center bg-tq-surface">
      <Image
        source={require('../../../assets/LightModeHorizontalLockupLogo.png')}
        style={{ height: 54, width: 82 }}
        resizeMode="contain"
      />
    </View>
  );
}
