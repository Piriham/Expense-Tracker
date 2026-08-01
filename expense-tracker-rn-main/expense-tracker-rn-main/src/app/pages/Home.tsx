
import React from 'react';
import { SafeAreaView, StyleSheet, View } from 'react-native';
import Spends from './Spends';
import Header from './Header';

const Home = () => {
  return (
    <SafeAreaView style={styles.safeArea}>
        {/* Top bar: branding + tappable avatar that opens the profile modal. */}
        <Header/>
      <View style={styles.container}>

        {/* The scrollable/rendered list of expenses. */}
        <View style={styles.spendsContainer}>
          <Spends />
        </View>
      </View>
    </SafeAreaView>

  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: 'white',
  },
  container: {
    flex: 1,
    paddingHorizontal: 16,
    flexDirection: 'column',
  },
  spendsContainer: {
    marginTop: 20,
  },
});

export default Home;
