// Recognize subtitle lines locally in bottom crops supplied by the media decoder.
#import <Foundation/Foundation.h>
#import <Vision/Vision.h>
#import <CoreGraphics/CoreGraphics.h>
int main(int argc, const char *argv[]) {
  @autoreleasepool {
    if (argc != 2) return 2;
    NSString *folder = [NSString stringWithUTF8String:argv[1]];
    NSError *error = nil;
    NSArray *names = [[NSFileManager.defaultManager contentsOfDirectoryAtPath:folder error:&error] sortedArrayUsingSelector:@selector(compare:)];
    if (!names) return 1;
    NSMutableArray *frames = [NSMutableArray array];
    for (NSString *name in names) @autoreleasepool {
      if (![name.pathExtension isEqualToString:@"jpg"]) continue;
      NSURL *url = [NSURL fileURLWithPath:[folder stringByAppendingPathComponent:name]];
      VNRecognizeTextRequest *request = [VNRecognizeTextRequest new];
      request.recognitionLevel = VNRequestTextRecognitionLevelAccurate;
      request.recognitionLanguages = @[@"zh-Hans", @"en-US"];
      request.usesLanguageCorrection = YES;
      VNImageRequestHandler *handler = [[VNImageRequestHandler alloc] initWithURL:url options:@{}];
      if (![handler performRequests:@[request] error:&error]) return 1;
      NSMutableArray *lines = [NSMutableArray array];
      for (VNRecognizedTextObservation *hit in request.results) {
        VNRecognizedText *text = [hit topCandidates:1].firstObject;
        CGRect box = hit.boundingBox;
        if (text.confidence < .24 || box.size.height < .022 || fabs(CGRectGetMidX(box) - .5) > .32) continue;
        [lines addObject:@{@"y":@(CGRectGetMidY(box)), @"x":@(CGRectGetMidX(box)), @"text":text.string}];
      }
      [lines sortUsingComparator:^NSComparisonResult(NSDictionary *a, NSDictionary *b) {
        return [b[@"y"] compare:a[@"y"]];
      }];
      [frames addObject:[lines valueForKey:@"text"]];
    }
    NSData *json = [NSJSONSerialization dataWithJSONObject:frames options:0 error:&error];
    if (!json) return 1;
    [NSFileHandle.fileHandleWithStandardOutput writeData:json];
    return 0;
  }
}
